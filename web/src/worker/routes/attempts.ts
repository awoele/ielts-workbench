import { Hono } from "hono";

import {
  AttemptImportRequestSchema,
  type AttemptImportResponse,
  type AttemptListResponse,
} from "../../shared/attempts";
import { AuthenticatedRateLimiter } from "../auth/authenticated-rate-limit";
import { readPrivateAccountId } from "../auth/private-read";
import { readSession } from "../auth/session";
import {
  AttemptConflictError,
  AttemptRepository,
} from "../db/attempt-repository";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import { ApiError, apiErrorResponse } from "../http/errors";
import { assertGetOrigin, assertMutationOrigin } from "../http/origin";
import { readBoundedJson } from "../http/read-json";

const IMPORT_BODY_LIMIT_BYTES = 128 * 1024;
const IMPORT_RATE_LIMIT_PER_MINUTE = 30;
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 100;

export const attemptRoutes = new Hono<{ Bindings: Env }>();

function rateLimitedResponse(retryAfterSeconds: number): Response {
  const response = apiErrorResponse(
    new ApiError(
      429,
      "attempt_import_rate_limited",
      "Too many attempt imports. Try again shortly.",
    ),
  );
  const headers = new Headers(response.headers);
  headers.set("Retry-After", String(retryAfterSeconds));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseBoundedInteger(
  value: string | null,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value === null) {
    return fallback;
  }
  if (!/^\d+$/u.test(value)) {
    throw new ApiError(400, "invalid_query", "Attempt query is invalid.");
  }
  const parsed = Number(value);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new ApiError(400, "invalid_query", "Attempt query is invalid.");
  }
  return parsed;
}

attemptRoutes.post("/import", async (context) => {
  const request = context.req.raw;
  assertMutationOrigin(request, context.env);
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

  const rateLimit = await new AuthenticatedRateLimiter(context.env.DB).consume(
    session.tokenHash,
    "attempt_import",
    IMPORT_RATE_LIMIT_PER_MINUTE,
  );
  if (!rateLimit.allowed) {
    return rateLimitedResponse(rateLimit.retryAfterSeconds ?? 60);
  }

  const parsed = AttemptImportRequestSchema.safeParse(
    await readBoundedJson(request, IMPORT_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_attempt_import",
      "Attempt import is invalid.",
    );
  }

  const repository = new AttemptRepository(context.env.DB);
  try {
    const records = await repository.importBatch(
      session.accountId,
      parsed.data.records,
    );
    const body: AttemptImportResponse = {
      schema_version: "attempt-import.v1",
      records,
      sync_sequence: await repository.getSyncSequence(session.accountId),
    };
    return context.json(body, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    if (error instanceof AttemptConflictError) {
      throw new ApiError(
        409,
        "attempt_id_conflict",
        "Attempt id already belongs to different content.",
        { attempt_id: error.attemptId },
      );
    }
    throw error;
  }
});

attemptRoutes.get("/", async (context) => {
  const request = context.req.raw;
  assertGetOrigin(request, context.env);
  const accountId = await readPrivateAccountId(request, context.env);
  if (accountId === null) {
    throw new ApiError(
      401,
      "authentication_required",
      "An authenticated session is required.",
    );
  }

  const url = new URL(request.url);
  const allowedKeys = new Set(["after", "limit"]);
  if (
    [...url.searchParams.keys()].some((key) => !allowedKeys.has(key)) ||
    url.searchParams.getAll("after").length > 1 ||
    url.searchParams.getAll("limit").length > 1
  ) {
    throw new ApiError(400, "invalid_query", "Attempt query is invalid.");
  }
  const after = parseBoundedInteger(
    url.searchParams.get("after"),
    0,
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const limit = parseBoundedInteger(
    url.searchParams.get("limit"),
    DEFAULT_LIST_LIMIT,
    1,
    MAX_LIST_LIMIT,
  );

  const page = await new AttemptRepository(context.env.DB).list(
    accountId,
    after,
    limit,
  );
  const body: AttemptListResponse = {
    schema_version: "attempt-list.v1",
    records: page.records,
    next_after: page.nextAfter,
    has_more: page.hasMore,
    sync_sequence: page.syncSequence,
  };
  return context.json(body, 200, { "Cache-Control": "no-store" });
});
