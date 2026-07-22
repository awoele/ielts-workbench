import { Hono } from "hono";

import { AiReviewRequestSchema } from "../../shared/ai-review";
import { AuthenticatedRateLimiter } from "../auth/authenticated-rate-limit";
import { readSession } from "../auth/session";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import { evaluateOpenIelts } from "../ai-review/openielts";
import { ApiError, apiErrorResponse } from "../http/errors";
import { assertMutationOrigin } from "../http/origin";
import { readBoundedJson } from "../http/read-json";

const AI_REVIEW_BODY_LIMIT_BYTES = 48 * 1024;
const AI_REVIEW_RATE_LIMIT_PER_MINUTE = 8;

export const aiReviewRoutes = new Hono<{ Bindings: Env }>();

function rateLimitedResponse(retryAfterSeconds: number): Response {
  const response = apiErrorResponse(
    new ApiError(
      429,
      "ai_review_rate_limited",
      "Too many AI review requests. Try again shortly.",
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

aiReviewRoutes.post("/", async (context) => {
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
    "ai_review",
    AI_REVIEW_RATE_LIMIT_PER_MINUTE,
  );
  if (!rateLimit.allowed) {
    return rateLimitedResponse(rateLimit.retryAfterSeconds ?? 60);
  }

  const parsed = AiReviewRequestSchema.safeParse(
    await readBoundedJson(request, AI_REVIEW_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_ai_review_request",
      "AI review request is invalid.",
    );
  }

  const body = await evaluateOpenIelts(parsed.data, context.env);
  return context.json(body, 200, { "Cache-Control": "no-store" });
});
