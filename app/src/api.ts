import type {
  AttemptPayload,
  AttemptRecord,
  ExerciseDetail,
  ExerciseSummary,
  ProgressSummary,
  Skill,
} from "./types.js";

const API_ROOT = "/api/v1";

type JsonRecord = Record<string, unknown>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "request_failed") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorDetails(payload: unknown, fallback: string): { message: string; code: string } {
  if (!isRecord(payload) || !isRecord(payload.error)) {
    return { message: fallback, code: "request_failed" };
  }
  const message = typeof payload.error.message === "string" ? payload.error.message : fallback;
  const code = typeof payload.error.code === "string" ? payload.error.code : "request_failed";
  return { message, code };
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("无法连接本地服务。请确认 Workbench 仍在运行。", 0, "offline");
  }

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    payload = await response.json();
  }

  if (!response.ok) {
    const details = errorDetails(payload, `本地服务返回 ${response.status}`);
    throw new ApiError(details.message, response.status, details.code);
  }
  return payload as T;
}

function extractArray<T>(payload: unknown, keys: string[]): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (isRecord(payload)) {
    for (const key of keys) {
      const value = payload[key];
      if (Array.isArray(value)) {
        return value as T[];
      }
    }
  }
  return [];
}

function extractRecord<T>(payload: unknown, keys: string[]): T {
  if (isRecord(payload)) {
    for (const key of keys) {
      const value = payload[key];
      if (isRecord(value)) {
        return value as T;
      }
    }
  }
  return payload as T;
}

export async function listExercises(): Promise<ExerciseSummary[]> {
  const payload = await requestJson<unknown>("/exercises");
  return extractArray<ExerciseSummary>(payload, ["items", "exercises"]);
}

export async function getExercise(exerciseId: string): Promise<ExerciseDetail> {
  const payload = await requestJson<unknown>(`/exercises/${encodeURIComponent(exerciseId)}`);
  const exercise = extractRecord<ExerciseDetail>(payload, ["exercise", "item"]);
  return {
    ...exercise,
    content_blocks: exercise.content_blocks ?? [],
    resources: (exercise.resources ?? []).map((resource) => ({
      ...resource,
      url: resource.url ?? resource.resource_url ?? "",
    })),
  };
}

export async function submitAttempt(payload: AttemptPayload): Promise<AttemptRecord> {
  const response = await requestJson<unknown>("/attempts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return extractRecord<AttemptRecord>(response, ["attempt", "record"]);
}

export async function getAttempt(attemptId: string): Promise<AttemptRecord> {
  const payload = await requestJson<unknown>(`/attempts/${encodeURIComponent(attemptId)}`);
  return extractRecord<AttemptRecord>(payload, ["attempt", "record"]);
}

export async function listAttempts(
  options: { limit?: number; skill?: Skill } = {},
): Promise<AttemptRecord[]> {
  const search = new URLSearchParams();
  search.set("limit", String(options.limit ?? 20));
  if (options.skill) {
    search.set("skill", options.skill);
  }
  const payload = await requestJson<unknown>(`/attempts?${search.toString()}`);
  return extractArray<AttemptRecord>(payload, ["items", "attempts"]);
}

export async function getProgress(): Promise<ProgressSummary> {
  return requestJson<ProgressSummary>("/progress");
}
