import { Hono, type Context } from "hono";

import {
  EditorialArticleListResponseSchema,
  EditorialArticleResponseSchema,
  EditorialGenerationRequestSchema,
  EditorialGenerationResponseSchema,
  EditorialImportRequestSchema,
  EditorialImportResponseSchema,
  EditorialReaderDocumentSchema,
  EditorialSearchRequestSchema,
} from "../../shared/editorial";
import {
  deleteEditorialInteraction,
  getEditorialGeneration,
  startEditorialGeneration,
} from "../ai/gemini-editorial";
import { GeminiProviderError } from "../ai/gemini";
import { AuthenticatedRateLimiter } from "../auth/authenticated-rate-limit";
import { readSession } from "../auth/session";
import {
  EditorialRepository,
  type EditorialGenerationRecord,
  type SafeEditorialGenerationError,
} from "../db/editorial-repository";
import { SessionRepository } from "../db/session-repository";
import {
  AgentSearchError,
  searchEditorialSources,
} from "../editorial/agent-search";
import { searchEditorialSourcesWithGemini } from "../editorial/gemini-source-search";
import type { Env } from "../env";
import { ApiError, apiErrorResponse } from "../http/errors";
import { assertGetOrigin, assertMutationOrigin } from "../http/origin";
import { readBoundedJson } from "../http/read-json";
import {
  deletePrivateObject,
  editorialObjectKey,
  GcsStorageError,
  getPrivateObject,
  putPrivateObject,
} from "../storage/gcs";

const EDITORIAL_BODY_LIMIT_BYTES = 8 * 1024;
const EDITORIAL_IMPORT_BODY_LIMIT_BYTES = 512 * 1024;
const EDITORIAL_SEARCH_RATE_LIMIT_PER_MINUTE = 12;
const EDITORIAL_GENERATE_RATE_LIMIT_PER_MINUTE = 4;
const EDITORIAL_POLL_RATE_LIMIT_PER_MINUTE = 30;
const EDITORIAL_DELETE_RATE_LIMIT_PER_MINUTE = 20;
const EDITORIAL_IMPORT_RATE_LIMIT_PER_MINUTE = 10;
const EDITORIAL_ASSET_RATE_LIMIT_PER_MINUTE = 180;
const GENERATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,179}$/u;
const ARTICLE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ASSET_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,179}$/u;

type EditorialContext = Context<{ Bindings: Env }>;

export const editorialRoutes = new Hono<{ Bindings: Env }>();

function rateLimitedResponse(
  code: string,
  message: string,
  retryAfterSeconds: number,
): Response {
  const response = apiErrorResponse(new ApiError(429, code, message));
  const headers = new Headers(response.headers);
  headers.set("Retry-After", String(retryAfterSeconds));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function requireSession(
  context: EditorialContext,
  method: "get" | "mutation",
) {
  const request = context.req.raw;
  if (method === "mutation") assertMutationOrigin(request, context.env);
  else assertGetOrigin(request, context.env);
  const session = await readSession(
    request,
    new SessionRepository(context.env.DB),
  );
  if (session === null) {
    throw new ApiError(
      401,
      "authentication_required",
      "An authenticated session is required.",
    );
  }
  return session;
}

async function consumeRateLimit(
  context: EditorialContext,
  tokenHash: string,
  scope: string,
  limit: number,
  code: string,
  message: string,
): Promise<Response | null> {
  const status = await new AuthenticatedRateLimiter(context.env.DB).consume(
    tokenHash,
    scope,
    limit,
  );
  return status.allowed
    ? null
    : rateLimitedResponse(code, message, status.retryAfterSeconds ?? 60);
}

function readGenerationId(value: string): string {
  if (!GENERATION_ID_PATTERN.test(value)) {
    throw new ApiError(
      404,
      "editorial_generation_not_found",
      "Editorial generation was not found.",
    );
  }
  return value;
}

function readArticleSlug(value: string): string {
  if (value.length > 180 || !ARTICLE_SLUG_PATTERN.test(value)) {
    throw new ApiError(
      404,
      "editorial_article_not_found",
      "Editorial article was not found.",
    );
  }
  return value;
}

function readAssetId(value: string): string {
  if (!ASSET_ID_PATTERN.test(value)) {
    throw new ApiError(
      404,
      "editorial_asset_not_found",
      "Editorial asset was not found.",
    );
  }
  return value;
}

function safeGeminiFailure(error: GeminiProviderError): SafeEditorialGenerationError {
  return {
    code: `gemini_${error.kind}`,
    message: error.message,
    retryable:
      error.kind !== "refused" && error.kind !== "invalid_response",
  };
}

function providerApiError(
  error: AgentSearchError | GeminiProviderError | GcsStorageError,
  fields?: Record<string, string>,
): ApiError {
  const prefix =
    error instanceof AgentSearchError
      ? "editorial_search"
      : error instanceof GeminiProviderError
        ? "editorial_generation"
        : "editorial_storage";
  return new ApiError(
    error.status,
    `${prefix}_${error.kind}`,
    error.message,
    fields,
  );
}

async function cleanupTerminalInteraction(
  repository: EditorialRepository,
  ownerId: string,
  record: EditorialGenerationRecord,
  env: Env,
): Promise<void> {
  const interactionId = record.providerInteractionId;
  if (interactionId === null) return;
  try {
    await deleteEditorialInteraction(interactionId, env);
    await repository.clearProviderInteraction(
      ownerId,
      record.job.id,
      interactionId,
    );
  } catch {
    // Keep the interaction id in D1. A later status read retries the terminal
    // cleanup without losing the already persisted learner document/job.
  }
}

async function startQueuedGeneration(
  repository: EditorialRepository,
  ownerId: string,
  record: EditorialGenerationRecord,
  env: Env,
): Promise<EditorialGenerationRecord> {
  try {
    const handle = await startEditorialGeneration(
      {
        sourceUrl: record.job.source_url,
        sourceTitle: record.job.source_title,
        baselineBand: record.job.baseline_band,
        learningFocus: record.job.learning_focus,
      },
      env,
    );
    return repository.markGenerationRunning(
      ownerId,
      record.job.id,
      handle.interactionId,
    );
  } catch (error) {
    if (!(error instanceof GeminiProviderError)) throw error;
    const failure = safeGeminiFailure(error);
    if (failure.retryable) {
      // Leave the durable job queued. A later status request can safely retry
      // provider startup after a timeout, quota reset, or configuration fix.
      throw providerApiError(error, { job_id: record.job.id });
    }
    const failed = await repository.markGenerationFailed(
      ownerId,
      record.job.id,
      failure,
    );
    await cleanupTerminalInteraction(repository, ownerId, failed, env);
    throw providerApiError(error, { job_id: record.job.id });
  }
}

async function advanceRunningGeneration(
  repository: EditorialRepository,
  ownerId: string,
  record: EditorialGenerationRecord,
  env: Env,
): Promise<EditorialGenerationRecord> {
  const interactionId = record.providerInteractionId;
  if (interactionId === null) {
    const failed = await repository.markGenerationFailed(ownerId, record.job.id, {
      code: "provider_state_missing",
      message: "The editorial generation could not be resumed.",
      retryable: false,
    });
    return failed;
  }

  let poll;
  try {
    poll = await getEditorialGeneration(interactionId, env);
  } catch (error) {
    if (!(error instanceof GeminiProviderError)) throw error;
    const failure = safeGeminiFailure(error);
    if (failure.retryable) {
      throw providerApiError(error, { job_id: record.job.id });
    }
    const failed = await repository.markGenerationFailed(
      ownerId,
      record.job.id,
      failure,
    );
    await cleanupTerminalInteraction(repository, ownerId, failed, env);
    throw providerApiError(error, { job_id: record.job.id });
  }
  if (poll.state === "running") return record;

  if (poll.document.source.url !== record.job.source_url) {
    const failed = await repository.markGenerationFailed(ownerId, record.job.id, {
      code: "source_mismatch",
      message: "The generated issue did not match the selected source.",
      retryable: false,
    });
    await cleanupTerminalInteraction(repository, ownerId, failed, env);
    return failed;
  }

  const resolvedSlug = await repository.resolveArticleSlug(
    ownerId,
    poll.document.article_slug,
    poll.document.source.canonical_url,
  );
  const document = EditorialReaderDocumentSchema.parse({
    ...poll.document,
    article_slug: resolvedSlug,
  });
  const object = await putPrivateObject(env, {
    objectKey: editorialObjectKey(ownerId, resolvedSlug),
    contentType: "application/json",
    body: JSON.stringify(document),
  });
  const completed = await repository.completeGeneration(
    ownerId,
    record.job.id,
    document,
    object,
  );
  await cleanupTerminalInteraction(repository, ownerId, completed, env);
  return completed;
}

editorialRoutes.post("/search", async (context) => {
  const session = await requireSession(context, "mutation");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_search",
    EDITORIAL_SEARCH_RATE_LIMIT_PER_MINUTE,
    "editorial_search_rate_limited",
    "Too many editorial searches. Try again shortly.",
  );
  if (limited !== null) return limited;

  const parsed = EditorialSearchRequestSchema.safeParse(
    await readBoundedJson(context.req.raw, EDITORIAL_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_editorial_search_request",
      "Editorial search request is invalid.",
    );
  }
  try {
    let response;
    try {
      response = await searchEditorialSources(
        parsed.data.query,
        { pageSize: parsed.data.page_size },
        context.env,
      );
    } catch (error) {
      if (!(error instanceof AgentSearchError) || error.kind !== "not_configured") {
        throw error;
      }
      // Agent Search remains the durable discovery path. Gemini grounded
      // search is a stateless availability fallback for installations that
      // only have the existing Gemini server key configured.
      response = await searchEditorialSourcesWithGemini(
        parsed.data.query,
        { pageSize: Math.min(parsed.data.page_size, 10) },
        context.env,
      );
    }
    await new EditorialRepository(context.env.DB).saveSearchResponse(
      session.accountId,
      response,
    );
    return context.json(response, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    if (error instanceof AgentSearchError || error instanceof GeminiProviderError) {
      throw providerApiError(error);
    }
    throw error;
  }
});

editorialRoutes.post("/generations", async (context) => {
  const session = await requireSession(context, "mutation");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_generate",
    EDITORIAL_GENERATE_RATE_LIMIT_PER_MINUTE,
    "editorial_generation_rate_limited",
    "Too many editorial generations. Try again shortly.",
  );
  if (limited !== null) return limited;

  const parsed = EditorialGenerationRequestSchema.safeParse(
    await readBoundedJson(context.req.raw, EDITORIAL_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_editorial_generation_request",
      "Editorial generation request is invalid.",
    );
  }
  const repository = new EditorialRepository(context.env.DB);
  const lookup = await repository.findSearchResult(
    session.accountId,
    parsed.data.result_id,
  );
  if (lookup.state === "missing") {
    throw new ApiError(
      404,
      "editorial_search_result_not_found",
      "Editorial search result was not found.",
    );
  }
  if (lookup.state === "expired") {
    throw new ApiError(
      410,
      "editorial_search_result_expired",
      "Editorial search result has expired. Search again.",
    );
  }

  const queued = await repository.createGeneration(
    session.accountId,
    lookup.result,
    parsed.data,
  );
  const running = await startQueuedGeneration(
    repository,
    session.accountId,
    queued,
    context.env,
  );
  const body = EditorialGenerationResponseSchema.parse({ job: running.job });
  return context.json(body, 202, { "Cache-Control": "no-store" });
});

editorialRoutes.get("/generations/:id", async (context) => {
  const session = await requireSession(context, "get");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_poll",
    EDITORIAL_POLL_RATE_LIMIT_PER_MINUTE,
    "editorial_poll_rate_limited",
    "Too many editorial status checks. Try again shortly.",
  );
  if (limited !== null) return limited;

  const generationId = readGenerationId(context.req.param("id"));
  const repository = new EditorialRepository(context.env.DB);
  let record = await repository.findGeneration(session.accountId, generationId);
  if (record === null) {
    throw new ApiError(
      404,
      "editorial_generation_not_found",
      "Editorial generation was not found.",
    );
  }
  if (record.job.state === "queued") {
    record = await startQueuedGeneration(
      repository,
      session.accountId,
      record,
      context.env,
    );
  }
  if (record.job.state === "running") {
    try {
      record = await advanceRunningGeneration(
        repository,
        session.accountId,
        record,
        context.env,
      );
    } catch (error) {
      if (error instanceof GcsStorageError) {
        throw providerApiError(error, { job_id: record.job.id });
      }
      throw error;
    }
  } else {
    await cleanupTerminalInteraction(
      repository,
      session.accountId,
      record,
      context.env,
    );
  }
  const body = EditorialGenerationResponseSchema.parse({ job: record.job });
  return context.json(body, 200, { "Cache-Control": "no-store" });
});

editorialRoutes.get("/articles", async (context) => {
  const session = await requireSession(context, "get");
  const url = new URL(context.req.url);
  if ([...url.searchParams.keys()].length > 0) {
    throw new ApiError(
      400,
      "invalid_query",
      "Editorial article query is invalid.",
    );
  }
  const articles = await new EditorialRepository(context.env.DB).listArticles(
    session.accountId,
  );
  const body = EditorialArticleListResponseSchema.parse({
    schema_version: "editorial-article-list.v1",
    articles,
  });
  return context.json(body, 200, { "Cache-Control": "no-store" });
});

editorialRoutes.post("/imports", async (context) => {
  const session = await requireSession(context, "mutation");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_import",
    EDITORIAL_IMPORT_RATE_LIMIT_PER_MINUTE,
    "editorial_import_rate_limited",
    "Too many editorial imports. Try again shortly.",
  );
  if (limited !== null) return limited;

  const parsed = EditorialImportRequestSchema.safeParse(
    await readBoundedJson(
      context.req.raw,
      EDITORIAL_IMPORT_BODY_LIMIT_BYTES,
    ),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_editorial_import_request",
      "Editorial import request is invalid.",
    );
  }

  const repository = new EditorialRepository(context.env.DB);
  const requestedSlug = parsed.data.document.article_slug;
  const resolvedSlug = await repository.resolveArticleSlug(
    session.accountId,
    requestedSlug,
    parsed.data.document.source.canonical_url,
  );
  if (resolvedSlug !== requestedSlug) {
    throw new ApiError(
      409,
      "editorial_import_slug_conflict",
      "Editorial import conflicts with an existing source slug.",
    );
  }
  const ownedPrefix = `editorial/${session.accountId}/${resolvedSlug}/`;
  const documentObjectKey = editorialObjectKey(
    session.accountId,
    resolvedSlug,
  );
  if (
    parsed.data.assets.some(
      (asset) =>
        !asset.object_key.startsWith(ownedPrefix) ||
        asset.object_key === documentObjectKey,
    )
  ) {
    throw new ApiError(
      400,
      "invalid_editorial_import_assets",
      "Imported assets must stay inside the owned editorial article.",
    );
  }

  const importedAt = new Date();
  let documentObject;
  try {
    documentObject = await putPrivateObject(context.env, {
      objectKey: documentObjectKey,
      contentType: "application/json",
      body: JSON.stringify(parsed.data.document),
    });
  } catch (error) {
    if (error instanceof GcsStorageError) throw providerApiError(error);
    throw error;
  }

  let record;
  try {
    record = await repository.importReadyArticle(
      session.accountId,
      {
        document: parsed.data.document,
        documentObject,
        assets: parsed.data.assets,
      },
      importedAt,
    );
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        400,
        "invalid_editorial_import_request",
        "Editorial import request is invalid.",
      );
    }
    throw error;
  }
  const body = EditorialImportResponseSchema.parse({
    schema_version: "editorial-import.v1",
    article: record.article,
    assets: record.assets,
    document_sha256: documentObject.sha256,
    imported_at: importedAt.toISOString(),
  });
  return context.json(body, 200, { "Cache-Control": "no-store" });
});

editorialRoutes.get("/articles/:slug/assets/:assetId", async (context) => {
  const session = await requireSession(context, "get");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_asset",
    EDITORIAL_ASSET_RATE_LIMIT_PER_MINUTE,
    "editorial_asset_rate_limited",
    "Too many editorial asset requests. Try again shortly.",
  );
  if (limited !== null) return limited;

  const articleSlug = readArticleSlug(context.req.param("slug"));
  const assetId = readAssetId(context.req.param("assetId"));
  const record = await new EditorialRepository(context.env.DB).getArticle(
    session.accountId,
    articleSlug,
  );
  const asset = record?.assets.find((candidate) => candidate.id === assetId);
  if (asset === undefined) {
    throw new ApiError(
      404,
      "editorial_asset_not_found",
      "Editorial asset was not found.",
    );
  }

  let stored;
  try {
    stored = await getPrivateObject(context.env, asset.object_key);
  } catch (error) {
    if (error instanceof GcsStorageError) throw providerApiError(error);
    throw error;
  }
  if (
    stored.contentType !== asset.content_type ||
    stored.byteSize !== asset.byte_size ||
    stored.sha256 !== asset.sha256
  ) {
    throw new ApiError(
      502,
      "editorial_asset_integrity_failed",
      "Editorial asset failed its integrity check.",
    );
  }

  const fileName = asset.object_key.split("/").at(-1) ?? `${asset.id}.bin`;
  const disposition =
    asset.kind === "image" || asset.kind === "pdf" || asset.kind === "audio"
      ? "inline"
      : "attachment";
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Disposition": `${disposition}; filename="${fileName}"`,
    "Content-Length": String(stored.byteSize),
    "Content-Type": stored.contentType,
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  });
  if (stored.contentType === "text/html") {
    headers.set("Content-Security-Policy", "sandbox");
  }
  return new Response(stored.body, { status: 200, headers });
});

editorialRoutes.get("/articles/:slug", async (context) => {
  const session = await requireSession(context, "get");
  const articleSlug = readArticleSlug(context.req.param("slug"));
  const record = await new EditorialRepository(context.env.DB).getArticle(
    session.accountId,
    articleSlug,
  );
  if (record === null || record.document === null) {
    throw new ApiError(
      404,
      "editorial_article_not_found",
      "Editorial article was not found.",
    );
  }
  let stored;
  try {
    stored = await getPrivateObject(context.env, record.document.objectKey);
  } catch (error) {
    if (error instanceof GcsStorageError) throw providerApiError(error);
    throw error;
  }
  if (
    stored.contentType !== record.document.contentType ||
    stored.byteSize !== record.document.byteSize ||
    stored.sha256 !== record.document.sha256
  ) {
    throw new ApiError(
      502,
      "editorial_document_integrity_failed",
      "Editorial content failed its integrity check.",
    );
  }
  let document;
  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false,
    }).decode(stored.body);
    document = EditorialReaderDocumentSchema.parse(JSON.parse(text) as unknown);
  } catch {
    throw new ApiError(
      502,
      "editorial_document_invalid",
      "Editorial content is unavailable.",
    );
  }
  if (document.article_slug !== record.article.slug) {
    throw new ApiError(
      502,
      "editorial_document_integrity_failed",
      "Editorial content failed its integrity check.",
    );
  }
  const body = EditorialArticleResponseSchema.parse({
    schema_version: "editorial-article.v1",
    article: record.article,
    document,
    assets: record.assets,
  });
  return context.json(body, 200, { "Cache-Control": "no-store" });
});

editorialRoutes.delete("/articles/:slug", async (context) => {
  const session = await requireSession(context, "mutation");
  const limited = await consumeRateLimit(
    context,
    session.tokenHash,
    "editorial_delete",
    EDITORIAL_DELETE_RATE_LIMIT_PER_MINUTE,
    "editorial_delete_rate_limited",
    "Too many editorial deletions. Try again shortly.",
  );
  if (limited !== null) return limited;

  const articleSlug = readArticleSlug(context.req.param("slug"));
  const repository = new EditorialRepository(context.env.DB);
  const deletion = await repository.prepareArticleDeletion(
    session.accountId,
    articleSlug,
  );
  if (deletion === null) {
    throw new ApiError(
      404,
      "editorial_article_not_found",
      "Editorial article was not found.",
    );
  }
  try {
    for (const objectKey of deletion.objectKeys) {
      await deletePrivateObject(context.env, objectKey);
    }
  } catch (error) {
    if (error instanceof GcsStorageError) throw providerApiError(error);
    throw error;
  }
  await repository.deleteArticle(session.accountId, articleSlug);
  return context.body(null, 204, { "Cache-Control": "no-store" });
});
