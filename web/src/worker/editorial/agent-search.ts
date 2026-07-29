import {
  EditorialHttpsUrlSchema,
  EditorialSearchResultSchema,
  EditorialSearchResponseSchema,
  type EditorialSearchResponse,
  type EditorialSearchResult,
} from "../../shared/editorial";
import {
  GoogleOAuthError,
  getGoogleAccessToken,
} from "../google/oauth";

export const AGENT_SEARCH_REQUEST_TIMEOUT_MS = 15_000;
const AGENT_SEARCH_MAX_RESULTS = 10;
const AGENT_SEARCH_SERVING_CONFIG = "default_search";

export type AgentSearchFailureKind =
  | "not_configured"
  | "invalid_request"
  | "timeout"
  | "invalid_key"
  | "quota_exhausted"
  | "provider_error"
  | "invalid_response";

export class AgentSearchError extends Error {
  readonly kind: AgentSearchFailureKind;
  readonly status: 400 | 502 | 503 | 504;

  constructor(
    kind: AgentSearchFailureKind,
    status: 400 | 502 | 503 | 504,
    message: string,
  ) {
    super(message);
    this.name = "AgentSearchError";
    this.kind = kind;
    this.status = status;
  }
}

export interface AgentSearchOptions {
  readonly pageSize?: number;
  readonly signal?: AbortSignal;
  readonly now?: () => string;
}

export interface AgentSearchEnv {
  readonly GOOGLE_SERVICE_ACCOUNT_JSON_B64?: string;
  readonly GOOGLE_CLOUD_PROJECT?: string;
  readonly AGENT_SEARCH_LOCATION?: string;
  readonly AGENT_SEARCH_DATA_STORE_ID?: string;
}

interface ProviderSearchBody {
  results?: unknown;
}

function normalizeQuery(query: string): string {
  const normalized = query.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (normalized.length < 2 || normalized.length > 120) {
    throw new AgentSearchError(
      "invalid_request",
      400,
      "Search query must contain 2 to 120 characters.",
    );
  }
  return normalized;
}

function boundedPageSize(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return AGENT_SEARCH_MAX_RESULTS;
  }
  return Math.min(
    AGENT_SEARCH_MAX_RESULTS,
    Math.max(1, Math.floor(value)),
  );
}

function configurationPart(
  value: string | undefined,
  maxLength: number,
): string | null {
  if (
    value === undefined ||
    value.length === 0 ||
    value.length > maxLength ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value)
  ) {
    return null;
  }
  return value;
}

function endpoint(env: AgentSearchEnv): string {
  const project = configurationPart(env.GOOGLE_CLOUD_PROJECT, 128);
  const location = configurationPart(env.AGENT_SEARCH_LOCATION, 128);
  const dataStore = configurationPart(env.AGENT_SEARCH_DATA_STORE_ID, 256);
  if (project === null || location === null || dataStore === null) {
    throw new AgentSearchError(
      "not_configured",
      503,
      "Agent Search is not configured.",
    );
  }
  return `https://discoveryengine.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/collections/default_collection/dataStores/${encodeURIComponent(dataStore)}/servingConfigs/${AGENT_SEARCH_SERVING_CONFIG}:search`;
}

function isTimeoutError(error: unknown): boolean {
  if (error === null || typeof error !== "object") {
    return false;
  }
  const name = Reflect.get(error, "name");
  return name === "TimeoutError" || name === "AbortError";
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const cleaned = value
    .replace(/<[^>]*>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (cleaned.length === 0) {
    return null;
  }
  return cleaned.slice(0, maxLength);
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function derivedData(result: unknown): Record<string, unknown> | null {
  const resultRecord = record(result);
  const document = record(resultRecord?.document);
  return record(document?.derivedStructData);
}

function snippetFrom(data: Record<string, unknown>): string | null {
  const snippets = data.snippets;
  if (Array.isArray(snippets)) {
    for (const entry of snippets) {
      const snippet = cleanText(record(entry)?.snippet, 1_200);
      if (snippet !== null) {
        return snippet;
      }
    }
  }
  return cleanText(data.description, 1_200);
}

function canonicalUrl(value: unknown): URL | null {
  if (typeof value !== "string") {
    return null;
  }
  try {
    const url = new URL(value);
    url.hash = "";
    return EditorialHttpsUrlSchema.safeParse(url.toString()).success
      ? url
      : null;
  } catch {
    return null;
  }
}

function sourceFrom(data: Record<string, unknown>, url: URL): string {
  return (
    cleanText(data.displayLink, 180) ??
    cleanText(data.siteName, 180) ??
    url.hostname.replace(/^www\./u, "").slice(0, 180)
  );
}

async function stableResultId(url: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(url),
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `search-${hex.slice(0, 32)}`;
}

async function mapResults(
  providerResults: readonly unknown[],
  pageSize: number,
  discoveredAt: string,
): Promise<EditorialSearchResult[]> {
  const mapped: EditorialSearchResult[] = [];
  const seenUrls = new Set<string>();
  for (const providerResult of providerResults) {
    if (mapped.length >= pageSize) {
      break;
    }
    const data = derivedData(providerResult);
    if (data === null) {
      continue;
    }
    const title = cleanText(data.title, 500);
    const url = canonicalUrl(data.link ?? data.uri);
    const snippet = snippetFrom(data);
    if (title === null || url === null || snippet === null) {
      continue;
    }
    const canonical = url.toString();
    if (seenUrls.has(canonical)) {
      continue;
    }
    seenUrls.add(canonical);

    const candidate = {
      id: await stableResultId(canonical),
      title,
      url: canonical,
      source: sourceFrom(data, url),
      snippet,
      discovered_at: discoveredAt,
    };
    const parsed = EditorialSearchResultSchema.safeParse(candidate);
    if (parsed.success) {
      mapped.push(parsed.data);
    }
  }
  return mapped;
}

function mapOAuthError(error: GoogleOAuthError): AgentSearchError {
  if (error.kind === "timeout") {
    return new AgentSearchError(
      "timeout",
      504,
      "Agent Search authentication timed out.",
    );
  }
  if (
    error.kind === "not_configured" ||
    error.kind === "invalid_configuration"
  ) {
    return new AgentSearchError(
      "not_configured",
      503,
      "Agent Search is not configured.",
    );
  }
  return new AgentSearchError(
    "provider_error",
    502,
    "Agent Search is temporarily unavailable.",
  );
}

export async function searchEditorialSources(
  query: string,
  options: AgentSearchOptions = {},
  env: AgentSearchEnv,
): Promise<EditorialSearchResponse> {
  const normalizedQuery = normalizeQuery(query);
  const pageSize = boundedPageSize(options.pageSize);
  const searchEndpoint = endpoint(env);

  let accessToken: string;
  try {
    accessToken = await getGoogleAccessToken(env);
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      throw mapOAuthError(error);
    }
    throw new AgentSearchError(
      "provider_error",
      502,
      "Agent Search is temporarily unavailable.",
    );
  }

  const timeoutSignal = AbortSignal.timeout(AGENT_SEARCH_REQUEST_TIMEOUT_MS);
  const signal =
    options.signal === undefined
      ? timeoutSignal
      : AbortSignal.any([options.signal, timeoutSignal]);
  let response: Response;
  try {
    response = await fetch(searchEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({
        query: normalizedQuery,
        pageSize,
        languageCode: "en",
      }),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new AgentSearchError(
        "timeout",
        504,
        "Agent Search timed out.",
      );
    }
    throw new AgentSearchError(
      "provider_error",
      502,
      "Agent Search is temporarily unavailable.",
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AgentSearchError(
        "invalid_key",
        503,
        "Agent Search authentication failed.",
      );
    }
    if (response.status === 429) {
      throw new AgentSearchError(
        "quota_exhausted",
        503,
        "Agent Search quota is unavailable.",
      );
    }
    throw new AgentSearchError(
      "provider_error",
      502,
      "Agent Search is temporarily unavailable.",
    );
  }

  let body: ProviderSearchBody;
  try {
    body = (await response.json()) as ProviderSearchBody;
  } catch {
    throw new AgentSearchError(
      "invalid_response",
      502,
      "Agent Search returned an invalid response.",
    );
  }
  if (
    body === null ||
    typeof body !== "object" ||
    (body.results !== undefined && !Array.isArray(body.results))
  ) {
    throw new AgentSearchError(
      "invalid_response",
      502,
      "Agent Search returned an invalid response.",
    );
  }

  const discoveredAt = (options.now ?? (() => new Date().toISOString()))();
  let results: EditorialSearchResult[];
  try {
    results = await mapResults(
      Array.isArray(body.results) ? body.results : [],
      pageSize,
      discoveredAt,
    );
    return EditorialSearchResponseSchema.parse({
      schema_version: "editorial-search.v1",
      query: normalizedQuery,
      results,
    });
  } catch (error) {
    if (error instanceof AgentSearchError) {
      throw error;
    }
    throw new AgentSearchError(
      "invalid_response",
      502,
      "Agent Search returned an invalid response.",
    );
  }
}
