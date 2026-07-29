import {
  EditorialArticleSummarySchema,
  EditorialAssetSchema,
  EditorialGenerationJobSchema,
  EditorialImportRequestSchema,
  EditorialReaderDocumentSchema,
  EditorialSearchResultSchema,
  type EditorialArticleSummary,
  type EditorialAsset,
  type EditorialGenerationJob,
  type EditorialGenerationRequest,
  type EditorialReaderDocument,
  type EditorialSearchResponse,
  type EditorialSearchResult,
} from "../../shared/editorial";

const OWNER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,179}$/u;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,179}$/u;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const SEARCH_RESULT_TTL_MS = 30 * 60 * 1000;

interface SearchResultRow {
  id: string;
  query: string;
  title: string;
  url: string;
  source: string;
  snippet: string;
  discovered_at: string;
  created_at: string;
  expires_at: string;
}

interface GenerationRow {
  id: string;
  search_result_id: string;
  source_url: string;
  source_title: string;
  baseline_band: number;
  learning_focus: string | null;
  status: string;
  provider_interaction_id: string | null;
  article_slug: string | null;
  error_code: string | null;
  error_message: string | null;
  error_retryable: number | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface ArticleRow {
  slug: string;
  source_url: string;
  source_name: string;
  title_en: string;
  title_zh: string;
  status: string;
  generated_at: string | null;
  updated_at: string;
}

interface DocumentRow {
  id: string;
  article_slug: string;
  schema_version: string;
  object_key: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  created_at: string;
  updated_at: string;
}

interface AssetRow {
  id: string;
  article_slug: string;
  kind: string;
  object_key: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  created_at: string;
}

export interface StoredEditorialSearchResult extends EditorialSearchResult {
  readonly query: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export type EditorialSearchResultLookup =
  | { readonly state: "found"; readonly result: StoredEditorialSearchResult }
  | { readonly state: "expired"; readonly result: null }
  | { readonly state: "missing"; readonly result: null };

export interface EditorialGenerationRecord {
  readonly job: EditorialGenerationJob;
  readonly searchResultId: string;
  readonly providerInteractionId: string | null;
}

export interface EditorialDocumentPointer {
  readonly id: string;
  readonly articleSlug: string;
  readonly schemaVersion: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface EditorialDocumentWrite {
  readonly objectKey: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly sha256: string;
}

export interface EditorialReadyImportInput {
  readonly document: EditorialReaderDocument;
  readonly documentObject: EditorialDocumentWrite;
  readonly assets: readonly EditorialAsset[];
}

export interface EditorialArticleRecord {
  readonly article: EditorialArticleSummary;
  readonly document: EditorialDocumentPointer | null;
  readonly assets: EditorialAsset[];
}

export interface EditorialDeletionRecord {
  readonly article: EditorialArticleSummary;
  readonly objectKeys: string[];
}

export interface SafeEditorialGenerationError {
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
}

function validDate(value: Date): string {
  if (!Number.isFinite(value.getTime())) {
    throw new TypeError("now must be a valid Date");
  }
  return value.toISOString();
}

function validateOwnerId(ownerId: string): string {
  const normalized = ownerId.trim();
  if (!OWNER_ID_PATTERN.test(normalized)) {
    throw new TypeError("ownerId is invalid");
  }
  return normalized;
}

function validateIdentifier(value: string, label: string): string {
  const normalized = value.trim();
  if (!IDENTIFIER_PATTERN.test(normalized)) {
    throw new TypeError(`${label} is invalid`);
  }
  return normalized;
}

function validateSlug(value: string): string {
  const normalized = value.trim();
  if (normalized.length > 180 || !SLUG_PATTERN.test(normalized)) {
    throw new TypeError("articleSlug is invalid");
  }
  return normalized;
}

function validateSha256(value: string): string {
  if (!SHA256_PATTERN.test(value)) {
    throw new TypeError("sha256 is invalid");
  }
  return value;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function toSearchResult(row: SearchResultRow): StoredEditorialSearchResult {
  const parsed = EditorialSearchResultSchema.parse({
    id: row.id,
    title: row.title,
    url: row.url,
    source: row.source,
    snippet: row.snippet,
    discovered_at: row.discovered_at,
  });
  validDate(new Date(row.created_at));
  validDate(new Date(row.expires_at));
  return {
    ...parsed,
    query: row.query,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function toGeneration(row: GenerationRow): EditorialGenerationRecord {
  const error =
    row.error_code === null ||
    row.error_message === null ||
    row.error_retryable === null
      ? null
      : {
          code: row.error_code,
          message: row.error_message,
          retryable: row.error_retryable === 1,
        };
  const job = EditorialGenerationJobSchema.parse({
    schema_version: "editorial-generation.v1",
    id: row.id,
    state: row.status,
    source_url: row.source_url,
    source_title: row.source_title,
    baseline_band: row.baseline_band,
    learning_focus: row.learning_focus,
    article_slug: row.article_slug,
    error,
    created_at: row.created_at,
    updated_at: row.updated_at,
    completed_at: row.completed_at,
  });
  return {
    job,
    searchResultId: row.search_result_id,
    providerInteractionId: row.provider_interaction_id,
  };
}

function toArticle(row: ArticleRow): EditorialArticleSummary {
  return EditorialArticleSummarySchema.parse({
    slug: row.slug,
    title_en: row.title_en,
    title_zh: row.title_zh,
    source_url: row.source_url,
    source_name: row.source_name,
    status: row.status,
    generated_at: row.generated_at,
    updated_at: row.updated_at,
  });
}

function toDocument(row: DocumentRow): EditorialDocumentPointer {
  validateSha256(row.sha256);
  if (!Number.isSafeInteger(row.byte_size) || row.byte_size < 0) {
    throw new Error("D1 returned an invalid editorial document size");
  }
  return {
    id: row.id,
    articleSlug: row.article_slug,
    schemaVersion: row.schema_version,
    objectKey: row.object_key,
    contentType: row.content_type,
    byteSize: row.byte_size,
    sha256: row.sha256,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAsset(row: AssetRow): EditorialAsset {
  return EditorialAssetSchema.parse({
    id: row.id,
    article_slug: row.article_slug,
    kind: row.kind,
    object_key: row.object_key,
    content_type: row.content_type,
    byte_size: row.byte_size,
    sha256: row.sha256,
    created_at: row.created_at,
  });
}

export class EditorialRepository {
  constructor(private readonly db: D1Database) {}

  async saveSearchResponse(
    ownerIdInput: string,
    response: EditorialSearchResponse,
    now: Date = new Date(),
  ): Promise<void> {
    const ownerId = validateOwnerId(ownerIdInput);
    const createdAt = validDate(now);
    const expiresAt = validDate(
      new Date(now.getTime() + SEARCH_RESULT_TTL_MS),
    );
    if (response.results.length === 0) return;
    await this.db.batch(
      response.results.map((result) =>
        this.db
          .prepare(
            `INSERT INTO editorial_search_results (
               owner_id, id, query, title, url, source, snippet,
               discovered_at, created_at, expires_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(owner_id, id) DO UPDATE SET
               query = excluded.query,
               title = excluded.title,
               url = excluded.url,
               source = excluded.source,
               snippet = excluded.snippet,
               discovered_at = excluded.discovered_at,
               created_at = excluded.created_at,
               expires_at = excluded.expires_at`,
          )
          .bind(
            ownerId,
            result.id,
            response.query,
            result.title,
            result.url,
            result.source,
            result.snippet,
            result.discovered_at,
            createdAt,
            expiresAt,
          ),
      ),
    );
  }

  async findSearchResult(
    ownerIdInput: string,
    resultIdInput: string,
    now: Date = new Date(),
  ): Promise<EditorialSearchResultLookup> {
    const ownerId = validateOwnerId(ownerIdInput);
    const resultId = validateIdentifier(resultIdInput, "resultId");
    const nowIso = validDate(now);
    const row = await this.db
      .prepare(
        `SELECT id, query, title, url, source, snippet, discovered_at,
                created_at, expires_at
         FROM editorial_search_results
         WHERE owner_id = ? AND id = ?
         LIMIT 1`,
      )
      .bind(ownerId, resultId)
      .first<SearchResultRow>();
    if (row === null) return { state: "missing", result: null };
    if (row.expires_at <= nowIso) return { state: "expired", result: null };
    return { state: "found", result: toSearchResult(row) };
  }

  async createGeneration(
    ownerIdInput: string,
    searchResult: StoredEditorialSearchResult,
    request: EditorialGenerationRequest,
    now: Date = new Date(),
    generationIdInput: string = crypto.randomUUID(),
  ): Promise<EditorialGenerationRecord> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const createdAt = validDate(now);
    await this.db
      .prepare(
        `INSERT INTO editorial_generations (
           owner_id, id, search_result_id, source_url, source_title,
           baseline_band, learning_focus, status, provider_interaction_id,
           article_slug, error_code, error_message, error_retryable,
           created_at, updated_at, completed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', NULL, NULL, NULL, NULL,
                   NULL, ?, ?, NULL)`,
      )
      .bind(
        ownerId,
        generationId,
        searchResult.id,
        searchResult.url,
        searchResult.title,
        request.baseline_band,
        request.learning_focus,
        createdAt,
        createdAt,
      )
      .run();
    const created = await this.findGeneration(ownerId, generationId);
    if (created === null) {
      throw new Error("D1 did not return the created editorial generation");
    }
    return created;
  }

  async findGeneration(
    ownerIdInput: string,
    generationIdInput: string,
  ): Promise<EditorialGenerationRecord | null> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const row = await this.db
      .prepare(
        `SELECT id, search_result_id, source_url, source_title, baseline_band,
                learning_focus, status, provider_interaction_id, article_slug,
                error_code, error_message, error_retryable, created_at,
                updated_at, completed_at
         FROM editorial_generations
         WHERE owner_id = ? AND id = ?
         LIMIT 1`,
      )
      .bind(ownerId, generationId)
      .first<GenerationRow>();
    return row === null ? null : toGeneration(row);
  }

  async markGenerationRunning(
    ownerIdInput: string,
    generationIdInput: string,
    interactionIdInput: string,
    now: Date = new Date(),
  ): Promise<EditorialGenerationRecord> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const interactionId = validateIdentifier(interactionIdInput, "interactionId");
    const updatedAt = validDate(now);
    await this.db
      .prepare(
        `UPDATE editorial_generations
         SET status = 'running', provider_interaction_id = ?, updated_at = ?
         WHERE owner_id = ? AND id = ? AND status IN ('queued', 'running')`,
      )
      .bind(interactionId, updatedAt, ownerId, generationId)
      .run();
    return this.requireGeneration(ownerId, generationId);
  }

  async markGenerationFailed(
    ownerIdInput: string,
    generationIdInput: string,
    error: SafeEditorialGenerationError,
    now: Date = new Date(),
  ): Promise<EditorialGenerationRecord> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const completedAt = validDate(now);
    const errorCode = validateIdentifier(error.code, "errorCode");
    const errorMessage = error.message.trim().slice(0, 500);
    if (errorMessage.length === 0) throw new TypeError("error message is invalid");
    await this.db
      .prepare(
        `UPDATE editorial_generations
         SET status = 'failed', article_slug = NULL, error_code = ?,
             error_message = ?, error_retryable = ?, updated_at = ?,
             completed_at = ?
         WHERE owner_id = ? AND id = ? AND status IN ('queued', 'running')`,
      )
      .bind(
        errorCode,
        errorMessage,
        error.retryable ? 1 : 0,
        completedAt,
        completedAt,
        ownerId,
        generationId,
      )
      .run();
    return this.requireGeneration(ownerId, generationId);
  }

  async resolveArticleSlug(
    ownerIdInput: string,
    requestedSlugInput: string,
    canonicalUrl: string,
  ): Promise<string> {
    const ownerId = validateOwnerId(ownerIdInput);
    const requestedSlug = validateSlug(requestedSlugInput);
    const canonicalHash = await sha256Hex(canonicalUrl);
    const existingSource = await this.db
      .prepare(
        `SELECT slug FROM editorial_articles
         WHERE owner_id = ? AND canonical_url_hash = ? LIMIT 1`,
      )
      .bind(ownerId, canonicalHash)
      .first<{ slug: string }>();
    if (existingSource !== null) return validateSlug(existingSource.slug);

    const collision = await this.db
      .prepare(
        `SELECT canonical_url_hash FROM editorial_articles
         WHERE owner_id = ? AND slug = ? LIMIT 1`,
      )
      .bind(ownerId, requestedSlug)
      .first<{ canonical_url_hash: string }>();
    if (collision === null || collision.canonical_url_hash === canonicalHash) {
      return requestedSlug;
    }
    const suffix = canonicalHash.slice(0, 10);
    return `${requestedSlug.slice(0, Math.max(1, 169 - suffix.length))}-${suffix}`;
  }

  async completeGeneration(
    ownerIdInput: string,
    generationIdInput: string,
    rawDocument: EditorialReaderDocument,
    rawPointer: EditorialDocumentWrite,
    now: Date = new Date(),
  ): Promise<EditorialGenerationRecord> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const document = EditorialReaderDocumentSchema.parse(rawDocument);
    const pointer = {
      objectKey: rawPointer.objectKey,
      contentType: rawPointer.contentType,
      byteSize: rawPointer.byteSize,
      sha256: validateSha256(rawPointer.sha256),
    };
    if (
      !Number.isSafeInteger(pointer.byteSize) ||
      pointer.byteSize < 0 ||
      pointer.byteSize > 100 * 1024 * 1024
    ) {
      throw new TypeError("document byte size is invalid");
    }
    const slug = await this.resolveArticleSlug(
      ownerId,
      document.article_slug,
      document.source.canonical_url,
    );
    if (slug !== document.article_slug) {
      throw new TypeError("document article slug was not resolved before upload");
    }
    if (!pointer.objectKey.startsWith(`editorial/${ownerId}/${slug}/`)) {
      throw new TypeError("document object key is outside the owned article");
    }
    if (pointer.contentType !== "application/json") {
      throw new TypeError("editorial reader documents must use application/json");
    }
    const canonicalHash = await sha256Hex(document.source.canonical_url);
    const completedAt = validDate(now);
    const documentId = `reader-${canonicalHash.slice(0, 32)}`;

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO editorial_articles (
             owner_id, slug, source_url, canonical_url_hash, source_title,
             source_name, source_author, source_published_at, title_en,
             title_zh, status, generated_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
           ON CONFLICT(owner_id, canonical_url_hash) DO UPDATE SET
             source_url = excluded.source_url,
             source_title = excluded.source_title,
             source_name = excluded.source_name,
             source_author = excluded.source_author,
             source_published_at = excluded.source_published_at,
             title_en = excluded.title_en,
             title_zh = excluded.title_zh,
             status = 'ready',
             generated_at = excluded.generated_at,
             updated_at = excluded.updated_at`,
        )
        .bind(
          ownerId,
          slug,
          document.source.url,
          canonicalHash,
          document.source.title,
          document.source.publisher,
          document.source.author,
          document.source.published_at,
          document.title_en,
          document.title_zh,
          document.generated_at,
          completedAt,
          completedAt,
        ),
      this.db
        .prepare(
          `INSERT INTO editorial_documents (
             owner_id, id, article_slug, schema_version, object_key,
             content_type, byte_size, sha256, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id, id) DO UPDATE SET
             article_slug = excluded.article_slug,
             schema_version = excluded.schema_version,
             object_key = excluded.object_key,
             content_type = excluded.content_type,
             byte_size = excluded.byte_size,
             sha256 = excluded.sha256,
             updated_at = excluded.updated_at`,
        )
        .bind(
          ownerId,
          documentId,
          slug,
          document.schema_version,
          pointer.objectKey,
          pointer.contentType,
          pointer.byteSize,
          pointer.sha256,
          completedAt,
          completedAt,
        ),
      this.db
        .prepare(
          `UPDATE editorial_generations
           SET status = 'succeeded', article_slug = ?, error_code = NULL,
               error_message = NULL, error_retryable = NULL, updated_at = ?,
               completed_at = ?
           WHERE owner_id = ? AND id = ? AND status IN ('queued', 'running')`,
        )
        .bind(slug, completedAt, completedAt, ownerId, generationId),
    ]);
    return this.requireGeneration(ownerId, generationId);
  }

  async clearProviderInteraction(
    ownerIdInput: string,
    generationIdInput: string,
    interactionIdInput: string,
  ): Promise<void> {
    const ownerId = validateOwnerId(ownerIdInput);
    const generationId = validateIdentifier(generationIdInput, "generationId");
    const interactionId = validateIdentifier(interactionIdInput, "interactionId");
    await this.db
      .prepare(
        `UPDATE editorial_generations SET provider_interaction_id = NULL
         WHERE owner_id = ? AND id = ? AND provider_interaction_id = ?
           AND status IN ('succeeded', 'failed')`,
      )
      .bind(ownerId, generationId, interactionId)
      .run();
  }

  async importReadyArticle(
    ownerIdInput: string,
    rawInput: EditorialReadyImportInput,
    now: Date = new Date(),
  ): Promise<EditorialArticleRecord> {
    const ownerId = validateOwnerId(ownerIdInput);
    const parsed = EditorialImportRequestSchema.parse({
      document: rawInput.document,
      assets: rawInput.assets,
    });
    const document = parsed.document;
    const assets = parsed.assets;
    const importedAt = validDate(now);
    const slug = await this.resolveArticleSlug(
      ownerId,
      document.article_slug,
      document.source.canonical_url,
    );
    if (slug !== document.article_slug) {
      throw new TypeError("import article slug conflicts with an existing source");
    }

    const pointer = {
      objectKey: rawInput.documentObject.objectKey.trim(),
      contentType: rawInput.documentObject.contentType.trim().toLowerCase(),
      byteSize: rawInput.documentObject.byteSize,
      sha256: validateSha256(rawInput.documentObject.sha256),
    };
    const ownedPrefix = `editorial/${ownerId}/${slug}/`;
    if (!pointer.objectKey.startsWith(ownedPrefix)) {
      throw new TypeError("document object key is outside the owned article");
    }
    if (pointer.contentType !== "application/json") {
      throw new TypeError("editorial reader documents must use application/json");
    }
    if (
      !Number.isSafeInteger(pointer.byteSize) ||
      pointer.byteSize < 0 ||
      pointer.byteSize > 100 * 1024 * 1024
    ) {
      throw new TypeError("document byte size is invalid");
    }
    for (const asset of assets) {
      if (!asset.object_key.startsWith(ownedPrefix)) {
        throw new TypeError("asset object key is outside the owned article");
      }
      if (asset.object_key === pointer.objectKey) {
        throw new TypeError("asset object key collides with the reader document");
      }
    }

    const canonicalHash = await sha256Hex(document.source.canonical_url);
    const documentId = `reader-${canonicalHash.slice(0, 32)}`;
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO editorial_articles (
             owner_id, slug, source_url, canonical_url_hash, source_title,
             source_name, source_author, source_published_at, title_en,
             title_zh, status, generated_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
           ON CONFLICT(owner_id, canonical_url_hash) DO UPDATE SET
             source_url = excluded.source_url,
             source_title = excluded.source_title,
             source_name = excluded.source_name,
             source_author = excluded.source_author,
             source_published_at = excluded.source_published_at,
             title_en = excluded.title_en,
             title_zh = excluded.title_zh,
             status = 'ready',
             generated_at = excluded.generated_at,
             updated_at = excluded.updated_at`,
        )
        .bind(
          ownerId,
          slug,
          document.source.url,
          canonicalHash,
          document.source.title,
          document.source.publisher,
          document.source.author,
          document.source.published_at,
          document.title_en,
          document.title_zh,
          document.generated_at,
          importedAt,
          importedAt,
        ),
      this.db
        .prepare(
          `INSERT INTO editorial_documents (
             owner_id, id, article_slug, schema_version, object_key,
             content_type, byte_size, sha256, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(owner_id, id) DO UPDATE SET
             article_slug = excluded.article_slug,
             schema_version = excluded.schema_version,
             object_key = excluded.object_key,
             content_type = excluded.content_type,
             byte_size = excluded.byte_size,
             sha256 = excluded.sha256,
             updated_at = excluded.updated_at`,
        )
        .bind(
          ownerId,
          documentId,
          slug,
          document.schema_version,
          pointer.objectKey,
          pointer.contentType,
          pointer.byteSize,
          pointer.sha256,
          importedAt,
          importedAt,
        ),
      ...assets.map((asset) =>
        this.db
          .prepare(
            `INSERT INTO editorial_assets (
               owner_id, id, article_slug, kind, object_key, content_type,
               byte_size, sha256, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(owner_id, id) DO UPDATE SET
               article_slug = excluded.article_slug,
               kind = excluded.kind,
               object_key = excluded.object_key,
               content_type = excluded.content_type,
               byte_size = excluded.byte_size,
               sha256 = excluded.sha256,
               created_at = excluded.created_at`,
          )
          .bind(
            ownerId,
            asset.id,
            slug,
            asset.kind,
            asset.object_key,
            asset.content_type,
            asset.byte_size,
            asset.sha256,
            asset.created_at,
          ),
      ),
    ]);

    const record = await this.getArticle(ownerId, slug);
    if (record === null || record.document === null) {
      throw new Error("D1 did not return the imported editorial article");
    }
    return record;
  }

  async listArticles(
    ownerIdInput: string,
    limit = 100,
  ): Promise<EditorialArticleSummary[]> {
    const ownerId = validateOwnerId(ownerIdInput);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be an integer from 1 to 100");
    }
    const rows = await this.db
      .prepare(
        `SELECT slug, source_url, source_name, title_en, title_zh, status,
                generated_at, updated_at
         FROM editorial_articles
         WHERE owner_id = ?
         ORDER BY updated_at DESC, slug ASC
         LIMIT ?`,
      )
      .bind(ownerId, limit)
      .all<ArticleRow>();
    return rows.results.map(toArticle);
  }

  async getArticle(
    ownerIdInput: string,
    articleSlugInput: string,
  ): Promise<EditorialArticleRecord | null> {
    const ownerId = validateOwnerId(ownerIdInput);
    const articleSlug = validateSlug(articleSlugInput);
    const articleRow = await this.db
      .prepare(
        `SELECT slug, source_url, source_name, title_en, title_zh, status,
                generated_at, updated_at
         FROM editorial_articles
         WHERE owner_id = ? AND slug = ?
         LIMIT 1`,
      )
      .bind(ownerId, articleSlug)
      .first<ArticleRow>();
    if (articleRow === null) return null;
    const documentRow = await this.db
      .prepare(
        `SELECT id, article_slug, schema_version, object_key, content_type,
                byte_size, sha256, created_at, updated_at
         FROM editorial_documents
         WHERE owner_id = ? AND article_slug = ?
         ORDER BY updated_at DESC LIMIT 1`,
      )
      .bind(ownerId, articleSlug)
      .first<DocumentRow>();
    const assetRows = await this.db
      .prepare(
        `SELECT id, article_slug, kind, object_key, content_type, byte_size,
                sha256, created_at
         FROM editorial_assets
         WHERE owner_id = ? AND article_slug = ?
         ORDER BY created_at, id`,
      )
      .bind(ownerId, articleSlug)
      .all<AssetRow>();
    return {
      article: toArticle(articleRow),
      document: documentRow === null ? null : toDocument(documentRow),
      assets: assetRows.results.map(toAsset),
    };
  }

  async prepareArticleDeletion(
    ownerIdInput: string,
    articleSlugInput: string,
  ): Promise<EditorialDeletionRecord | null> {
    const record = await this.getArticle(ownerIdInput, articleSlugInput);
    if (record === null) return null;
    return {
      article: record.article,
      objectKeys: [
        ...(record.document === null ? [] : [record.document.objectKey]),
        ...record.assets.map((asset) => asset.object_key),
      ].filter((value, index, values) => values.indexOf(value) === index),
    };
  }

  async deleteArticle(
    ownerIdInput: string,
    articleSlugInput: string,
  ): Promise<boolean> {
    const ownerId = validateOwnerId(ownerIdInput);
    const articleSlug = validateSlug(articleSlugInput);
    const existing = await this.getArticle(ownerId, articleSlug);
    if (existing === null) return false;
    await this.db.batch([
      this.db
        .prepare(
          `DELETE FROM editorial_generations
           WHERE owner_id = ? AND article_slug = ?`,
        )
        .bind(ownerId, articleSlug),
      this.db
        .prepare(
          `DELETE FROM editorial_articles WHERE owner_id = ? AND slug = ?`,
        )
        .bind(ownerId, articleSlug),
    ]);
    return true;
  }

  private async requireGeneration(
    ownerId: string,
    generationId: string,
  ): Promise<EditorialGenerationRecord> {
    const record = await this.findGeneration(ownerId, generationId);
    if (record === null) {
      throw new Error("Editorial generation was not found after transition");
    }
    return record;
  }
}
