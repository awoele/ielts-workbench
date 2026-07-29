import {
  PracticeSetIdSchema,
  SubmitPracticeRequestSchema,
  type PracticeSetListResponse,
  type PracticeSetResponse,
  type PracticeSubmissionResponse,
  type SubmitPracticeRequest,
} from "../../shared/practice";
import {
  AiReviewRequestSchema,
  type AiReviewRequest,
  type AiReviewResponse,
} from "../../shared/ai-review";
import {
  VocabularyExtractionRequestSchema,
  type VocabularyExtractionRequest,
  type VocabularyExtractionResponse,
} from "../../shared/vocabulary";
import {
  AttemptImportRequestSchema,
  type AttemptImportRecord,
  type AttemptImportResponse,
  type AttemptListResponse,
  type ProgressResponse,
} from "../../shared/attempts";

const REQUEST_TIMEOUT_MS = 15_000;

export interface ApiRequestOptions {
  method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
  body?: unknown;
  signal?: AbortSignal;
  onUnauthorized?: () => void;
  timeoutMs?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Readonly<Record<string, string>>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields === undefined ? undefined : { ...fields };
  }
}

function invalidApiUrl(): ApiError {
  return new ApiError(
    0,
    "invalid_api_url",
    "API requests must use a same-origin root-relative URL.",
  );
}

function assertSameOriginRelativePath(path: string): void {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\")
  ) {
    throw invalidApiUrl();
  }

  let parsed: URL;
  try {
    parsed = new URL(path, window.location.origin);
  } catch {
    throw invalidApiUrl();
  }

  const canonicalPath = `${parsed.pathname}${parsed.search}`;
  if (
    parsed.origin !== window.location.origin ||
    parsed.hash !== "" ||
    canonicalPath !== path
  ) {
    throw invalidApiUrl();
  }
}

function parseFields(value: unknown): Record<string, string> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const entries = Object.entries(value);
  if (!entries.every(([, field]) => typeof field === "string")) {
    return undefined;
  }

  return Object.fromEntries(entries) as Record<string, string>;
}

function decodeApiError(status: number, rawBody: string): ApiError {
  try {
    const value = JSON.parse(rawBody) as {
      error?: { code?: unknown; message?: unknown; fields?: unknown };
    };
    const error = value?.error;

    if (
      error !== undefined &&
      typeof error.code === "string" &&
      typeof error.message === "string"
    ) {
      return new ApiError(
        status,
        error.code,
        error.message,
        parseFields(error.fields),
      );
    }
  } catch {
    // The stable fallback below deliberately ignores untrusted response text.
  }

  return new ApiError(
    status,
    "request_failed",
    "云端请求未能完成，请稍后重试。",
  );
}

function serializeBody(body: unknown): string {
  try {
    const serialized = JSON.stringify(body);
    if (serialized === undefined) {
      throw new TypeError("Body is not JSON serializable");
    }
    return serialized;
  } catch {
    throw new ApiError(
      0,
      "invalid_request_body",
      "请求内容无法转换为 JSON。",
    );
  }
}

async function request<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  assertSameOriginRelativePath(path);

  const headers = new Headers({ Accept: "application/json" });
  const hasBody = options.body !== undefined;
  const body = hasBody ? serializeBody(options.body) : undefined;

  if (hasBody) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort(options.signal?.reason);

  if (options.signal?.aborted === true) {
    abortFromCaller();
  } else {
    options.signal?.addEventListener("abort", abortFromCaller, { once: true });
  }

  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      credentials: "same-origin",
      body,
      signal: controller.signal,
    });
    const rawBody = await response.text();

    if (!response.ok) {
      if (response.status === 401) {
        options.onUnauthorized?.();
      }
      throw decodeApiError(response.status, rawBody);
    }

    if (response.status === 204 || rawBody.length === 0) {
      return undefined as T;
    }

    try {
      return JSON.parse(rawBody) as T;
    } catch {
      throw new ApiError(
        response.status,
        "invalid_response",
        "云端返回了无法识别的响应，请重试。",
      );
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (timedOut) {
      throw new ApiError(
        0,
        "request_timeout",
        "云端响应超时，请检查网络后重试。",
      );
    }
    if (controller.signal.aborted) {
      throw new ApiError(0, "request_aborted", "请求已取消。");
    }
    throw new ApiError(
      0,
      "network_error",
      "暂时无法连接云端，请检查网络后重试。",
    );
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export const api = { request } as const;

type PracticeRequestOptions = Pick<
  ApiRequestOptions,
  "onUnauthorized" | "signal"
>;

function practiceSetPath(setId: string): string {
  const parsedSetId = PracticeSetIdSchema.safeParse(setId);
  if (!parsedSetId.success) {
    throw new ApiError(
      0,
      "invalid_practice_set_id",
      "练习题组编号无效，请返回题组列表后重试。",
    );
  }

  return `/api/v1/practice/sets/${parsedSetId.data}`;
}

export const practiceApi = {
  list(options: PracticeRequestOptions = {}): Promise<PracticeSetListResponse> {
    return request<PracticeSetListResponse>("/api/v1/practice/sets", options);
  },

  get(
    setId: string,
    options: PracticeRequestOptions = {},
  ): Promise<PracticeSetResponse> {
    return request<PracticeSetResponse>(practiceSetPath(setId), options);
  },

  submit(
    setId: string,
    submission: SubmitPracticeRequest,
    options: PracticeRequestOptions = {},
  ): Promise<PracticeSubmissionResponse> {
    const parsedSubmission = SubmitPracticeRequestSchema.safeParse(submission);
    if (!parsedSubmission.success) {
      throw new ApiError(
        0,
        "invalid_practice_submission",
        "作答内容格式无效，请检查后重试。",
      );
    }

    return request<PracticeSubmissionResponse>(
      `${practiceSetPath(setId)}/submit`,
      {
        ...options,
        method: "POST",
        body: parsedSubmission.data,
      },
    );
  },
} as const;

export interface AttemptListOptions extends PracticeRequestOptions {
  after?: number;
  limit?: number;
}

function boundedInteger(
  value: number | undefined,
  field: "after" | "limit",
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (
    !Number.isSafeInteger(value) ||
    value < (field === "after" ? 0 : 1) ||
    (field === "limit" && value > 100)
  ) {
    throw new ApiError(
      0,
      "invalid_attempt_query",
      "练习记录同步参数无效，请刷新后重试。",
    );
  }
  return value;
}

export const attemptApi = {
  import(
    records: readonly AttemptImportRecord[],
    options: PracticeRequestOptions = {},
  ): Promise<AttemptImportResponse> {
    const parsed = AttemptImportRequestSchema.safeParse({ records });
    if (!parsed.success) {
      throw new ApiError(
        0,
        "invalid_attempt_import",
        "待同步的练习记录格式无效。",
      );
    }

    return request<AttemptImportResponse>("/api/v1/attempts/import", {
      ...options,
      method: "POST",
      body: parsed.data,
    });
  },

  list(options: AttemptListOptions = {}): Promise<AttemptListResponse> {
    const after = boundedInteger(options.after, "after");
    const limit = boundedInteger(options.limit, "limit");
    const search = new URLSearchParams();
    if (after !== undefined) {
      search.set("after", String(after));
    }
    if (limit !== undefined) {
      search.set("limit", String(limit));
    }
    const query = search.toString();

    return request<AttemptListResponse>(
      `/api/v1/attempts${query.length === 0 ? "" : `?${query}`}`,
      options,
    );
  },

  progress(
    options: PracticeRequestOptions = {},
  ): Promise<ProgressResponse> {
    return request<ProgressResponse>("/api/v1/progress", options);
  },
} as const;

export const aiReviewApi = {
  review(
    review: AiReviewRequest,
    options: PracticeRequestOptions = {},
  ): Promise<AiReviewResponse> {
    const parsedReview = AiReviewRequestSchema.safeParse(review);
    if (!parsedReview.success) {
      throw new ApiError(
        0,
        "invalid_ai_review_request",
        "AI review request is invalid.",
      );
    }

    return request<AiReviewResponse>("/api/v1/ai-review", {
      ...options,
      method: "POST",
      body: parsedReview.data,
    });
  },
} as const;

export const vocabularyApi = {
  extract(
    extraction: VocabularyExtractionRequest,
    options: PracticeRequestOptions = {},
  ): Promise<VocabularyExtractionResponse> {
    const parsedExtraction =
      VocabularyExtractionRequestSchema.safeParse(extraction);
    if (!parsedExtraction.success) {
      throw new ApiError(
        0,
        "invalid_vocabulary_extraction_request",
        "词汇摘录请求格式无效，请检查文本和学习基线。",
      );
    }

    return request<VocabularyExtractionResponse>(
      "/api/v1/vocabulary/extract",
      {
        ...options,
        method: "POST",
        body: parsedExtraction.data,
        timeoutMs: 60_000,
      },
    );
  },
} as const;
