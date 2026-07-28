import { Hono } from "hono";

import { VocabularyExtractionRequestSchema } from "../../shared/vocabulary";
import { AuthenticatedRateLimiter } from "../auth/authenticated-rate-limit";
import { readSession } from "../auth/session";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import { ApiError, apiErrorResponse } from "../http/errors";
import { assertMutationOrigin } from "../http/origin";
import { readBoundedJson } from "../http/read-json";
import { extractVocabulary } from "../vocabulary/extract";

const VOCABULARY_BODY_LIMIT_BYTES = 48 * 1024;
const VOCABULARY_RATE_LIMIT_PER_MINUTE = 6;

export const vocabularyRoutes = new Hono<{ Bindings: Env }>();

function rateLimitedResponse(retryAfterSeconds: number): Response {
  const response = apiErrorResponse(
    new ApiError(
      429,
      "vocabulary_extraction_rate_limited",
      "AI 摘录请求过于频繁，请稍后再试。",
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

vocabularyRoutes.post("/extract", async (context) => {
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
    "vocabulary_extract",
    VOCABULARY_RATE_LIMIT_PER_MINUTE,
  );
  if (!rateLimit.allowed) {
    return rateLimitedResponse(rateLimit.retryAfterSeconds ?? 60);
  }

  const parsed = VocabularyExtractionRequestSchema.safeParse(
    await readBoundedJson(request, VOCABULARY_BODY_LIMIT_BYTES),
  );
  if (!parsed.success) {
    throw new ApiError(
      400,
      "invalid_vocabulary_extraction_request",
      "词汇摘录请求格式无效，请检查文本和学习基线。",
    );
  }

  const body = await extractVocabulary(parsed.data, context.env);
  return context.json(body, 200, { "Cache-Control": "no-store" });
});
