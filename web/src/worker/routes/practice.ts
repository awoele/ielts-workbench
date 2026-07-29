import { Hono } from "hono";

import {
  PracticeSetIdSchema,
  SubmitPracticeRequestSchema,
  type PracticeSetResponse,
} from "../../shared/practice";
import { AuthenticatedRateLimiter } from "../auth/authenticated-rate-limit";
import { readSession } from "../auth/session";
import {
  AttemptConflictError,
  AttemptRepository,
} from "../db/attempt-repository";
import {
  PracticeBankError,
  PracticeBankRepository,
} from "../db/practice-bank-repository";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import { ApiError, apiErrorResponse } from "../http/errors";
import { assertMutationOrigin } from "../http/origin";
import { readBoundedJson } from "../http/read-json";

const PUBLIC_CACHE_CONTROL =
  "public, max-age=300, stale-while-revalidate=86400";
const SUBMISSION_BODY_LIMIT_BYTES = 32 * 1024;
const SUBMISSION_RATE_LIMIT_PER_MINUTE = 30;

export const practiceRoutes = new Hono<{ Bindings: Env }>();

function rateLimitedResponse(retryAfterSeconds: number): Response {
  const response = apiErrorResponse(
    new ApiError(
      429,
      "submission_rate_limited",
      "Too many answer submissions. Try again shortly.",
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

function readSetId(rawSetId: string): string {
  const parsed = PracticeSetIdSchema.safeParse(rawSetId);
  if (!parsed.success) {
    throw new ApiError(404, "practice_set_not_found", "Practice set not found.");
  }
  return parsed.data;
}

practiceRoutes.get("/sets", async (context) => {
  const url = new URL(context.req.url);
  if ([...url.searchParams.keys()].length > 0) {
    throw new ApiError(
      400,
      "invalid_query",
      "Practice-set filters are invalid.",
    );
  }

  const body = await new PracticeBankRepository(context.env.DB).listSets();
  return context.json(body, 200, { "Cache-Control": PUBLIC_CACHE_CONTROL });
});

practiceRoutes.get("/sets/:setId", async (context) => {
  const setId = readSetId(context.req.param("setId"));
  const set = await new PracticeBankRepository(context.env.DB).getSet(setId);
  if (set === null) {
    throw new ApiError(404, "practice_set_not_found", "Practice set not found.");
  }
  const body: PracticeSetResponse = {
    schema_version: "practice-set.v1",
    set,
  };
  return context.json(body, 200, { "Cache-Control": PUBLIC_CACHE_CONTROL });
});

practiceRoutes.post("/sets/:setId/submit", async (context) => {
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

  const rateLimit = await new AuthenticatedRateLimiter(
    context.env.DB,
  ).consume(
    session.tokenHash,
    "practice_submit",
    SUBMISSION_RATE_LIMIT_PER_MINUTE,
  );
  if (!rateLimit.allowed) {
    return rateLimitedResponse(rateLimit.retryAfterSeconds ?? 60);
  }

  const parsed = SubmitPracticeRequestSchema.safeParse(
    await readBoundedJson(request, SUBMISSION_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_submission",
      "Practice submission is invalid.",
    );
  }

  const setId = readSetId(context.req.param("setId"));
  try {
    const marked = await new PracticeBankRepository(context.env.DB).submit(
      setId,
      parsed.data,
    );
    const attempt = await new AttemptRepository(context.env.DB).saveServerMarked(
      session.accountId,
      {
        attempt_id: parsed.data.attempt_id ?? crypto.randomUUID(),
        practice_id: setId,
        title: null,
        skill: "reading",
        correct: marked.correct_count,
        total: marked.question_count,
        question_results: marked.results.map((result) => ({
          question_id: result.question_id,
          // A null task type is the compact ledger's signal that this item was
          // not answered. Progress coaching must not turn omitted questions
          // into evidence of a task-type weakness.
          task_type:
            result.learner_response === null ? null : result.task_type,
          correct: result.is_correct,
        })),
      },
    );
    const body = {
      ...marked,
      attempt_id: attempt.attempt_id,
      submitted_at: attempt.submitted_at,
    };
    return context.json(body, 200, { "Cache-Control": "no-store" });
  } catch (error) {
    if (error instanceof AttemptConflictError) {
      throw new ApiError(
        409,
        "attempt_id_conflict",
        "Attempt id already belongs to different content.",
      );
    }
    if (error instanceof PracticeBankError) {
      if (error.code === "set_not_found") {
        throw new ApiError(
          404,
          "practice_set_not_found",
          "Practice set not found.",
        );
      }
      throw new ApiError(
        400,
        "question_not_in_set",
        "Submission contains a question outside this practice set.",
      );
    }
    throw error;
  }
});
