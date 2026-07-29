export const GEMINI_INTERACTIONS_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
export const GEMINI_MODEL = "gemini-3.6-flash";
export const GEMINI_REQUEST_TIMEOUT_MS = 55_000;
export const GEMINI_API_REVISION = "2026-05-20";

export type GeminiProviderFailureKind =
  | "not_configured"
  | "timeout"
  | "refused"
  | "invalid_key"
  | "quota_exhausted"
  | "provider_error"
  | "invalid_response";

export class GeminiProviderError extends Error {
  readonly kind: GeminiProviderFailureKind;
  readonly status: 502 | 503 | 504;

  constructor(
    kind: GeminiProviderFailureKind,
    status: 502 | 503 | 504,
    message: string,
  ) {
    super(message);
    this.name = "GeminiProviderError";
    this.kind = kind;
    this.status = status;
  }
}

type JsonSchema = Record<string, unknown>;

export interface GeminiStructuredRequest {
  systemInstruction: string;
  input: string;
  schema: JsonSchema;
  maxOutputTokens: number;
}

export interface GeminiStructuredUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

export interface GeminiStructuredResult<T> {
  data: T;
  model: string;
  usage?: GeminiStructuredUsage;
}

export interface GeminiErrorBody {
  code?: string;
  message?: string;
}

export interface GeminiInteractionBody {
  id?: string;
  model?: string;
  status?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      refusal?: string;
    }>;
  }>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_tokens?: number;
  };
  error?: GeminiErrorBody;
}

const REFUSAL_CODES = new Set([
  "safety",
  "recitation",
  "language",
  "prohibited_content",
  "spii",
  "blocklist",
  "image_safety",
  "image_prohibited_content",
  "image_recitation",
  "image_other",
  "content_blocked",
]);

export function mapGeminiProviderError(
  status: number,
  error: GeminiErrorBody | undefined,
): GeminiProviderError {
  const code = error?.code?.toLowerCase();
  if (code !== undefined && REFUSAL_CODES.has(code)) {
    return new GeminiProviderError(
      "refused",
      502,
      "Gemini declined to process this content.",
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    code === "authentication" ||
    code === "permission_denied"
  ) {
    return new GeminiProviderError(
      "invalid_key",
      503,
      "Gemini authentication failed.",
    );
  }
  if (
    status === 429 ||
    code === "quota_exceeded" ||
    code === "rate_limit_exceeded"
  ) {
    return new GeminiProviderError(
      "quota_exhausted",
      503,
      "Gemini quota is unavailable.",
    );
  }
  return new GeminiProviderError(
    "provider_error",
    502,
    "Gemini is temporarily unavailable.",
  );
}

export function isGeminiTimeoutError(error: unknown): boolean {
  if (error === null || typeof error !== "object") {
    return false;
  }
  const name = Reflect.get(error, "name");
  return name === "TimeoutError" || name === "AbortError";
}

export function extractGeminiOutputText(body: GeminiInteractionBody): string {
  const steps = body.steps ?? [];
  for (let stepIndex = steps.length - 1; stepIndex >= 0; stepIndex -= 1) {
    const step = steps[stepIndex];
    if (step?.type !== "model_output") {
      continue;
    }
    const parts: string[] = [];
    for (const content of step.content ?? []) {
      if (
        content.type === "refusal" ||
        (typeof content.refusal === "string" && content.refusal.length > 0)
      ) {
        throw new GeminiProviderError(
          "refused",
          502,
          "Gemini declined to process this content.",
        );
      }
      if (
        content.type === "text" &&
        typeof content.text === "string" &&
        content.text.length > 0
      ) {
        parts.push(content.text);
      }
    }
    if (parts.length > 0) {
      return parts.join("");
    }
  }
  throw new GeminiProviderError(
    "invalid_response",
    502,
    "Gemini returned an invalid response.",
  );
}

function normalizeTokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

export function normalizeGeminiUsage(
  usage: GeminiInteractionBody["usage"],
): GeminiStructuredUsage | undefined {
  if (usage === undefined) {
    return undefined;
  }
  const normalized: GeminiStructuredUsage = {
    input_tokens: normalizeTokenCount(usage.total_input_tokens),
    output_tokens: normalizeTokenCount(usage.total_output_tokens),
    total_tokens: normalizeTokenCount(usage.total_tokens),
  };
  const present = Object.entries(normalized).filter(
    ([, value]) => value !== undefined,
  );
  return present.length === 0
    ? undefined
    : Object.fromEntries(present) as GeminiStructuredUsage;
}

export async function generateGeminiStructured<T>(
  request: GeminiStructuredRequest,
  env: { GEMINI_API_KEY?: string },
): Promise<GeminiStructuredResult<T>> {
  const apiKey = env.GEMINI_API_KEY;
  if (apiKey === undefined || apiKey.trim().length === 0) {
    throw new GeminiProviderError(
      "not_configured",
      503,
      "Gemini is not configured.",
    );
  }

  let response: Response;
  try {
    response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Api-Revision": GEMINI_API_REVISION,
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(GEMINI_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model: GEMINI_MODEL,
        input: request.input,
        system_instruction: request.systemInstruction,
        store: false,
        response_format: [
          {
            type: "text",
            mime_type: "application/json",
            schema: request.schema,
          },
        ],
        generation_config: {
          max_output_tokens: request.maxOutputTokens,
          // Structured extraction and scoring need room for the JSON result.
          // Gemini's default medium thinking can consume most of this budget.
          thinking_level: "minimal",
        },
      }),
    });
  } catch (error) {
    if (isGeminiTimeoutError(error)) {
      throw new GeminiProviderError(
        "timeout",
        504,
        "Gemini response timed out.",
      );
    }
    throw new GeminiProviderError(
      "provider_error",
      502,
      "Gemini is temporarily unavailable.",
    );
  }

  let body: GeminiInteractionBody;
  try {
    body = (await response.json()) as GeminiInteractionBody;
  } catch {
    throw new GeminiProviderError(
      "invalid_response",
      502,
      "Gemini returned an invalid response.",
    );
  }

  if (!response.ok || body.error !== undefined) {
    throw mapGeminiProviderError(response.status, body.error);
  }
  if (body.status !== undefined && body.status !== "completed") {
    throw new GeminiProviderError(
      "invalid_response",
      502,
      "Gemini returned an incomplete response.",
    );
  }

  let data: T;
  try {
    data = JSON.parse(extractGeminiOutputText(body)) as T;
  } catch (error) {
    if (error instanceof GeminiProviderError) {
      throw error;
    }
    throw new GeminiProviderError(
      "invalid_response",
      502,
      "Gemini returned an invalid response.",
    );
  }

  const usage = normalizeGeminiUsage(body.usage);
  return {
    data,
    model: GEMINI_MODEL,
    ...(usage === undefined ? {} : { usage }),
  };
}
