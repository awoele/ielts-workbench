import { describe, expect, it } from "vitest";

import { GeminiProviderError } from "../../src/worker/ai/gemini";
import { aiReviewProviderError } from "../../src/worker/ai-review/review";

describe("AI provider errors", () => {
  it("turns quota failures into a short learner-facing message", () => {
    const error = aiReviewProviderError(
      new GeminiProviderError(
        "quota_exhausted",
        503,
        "provider details must not escape",
      ),
    );

    expect(error.status).toBe(503);
    expect(error.code).toBe("ai_review_quota_exhausted");
    expect(error.message).toBe(
      "AI 批改额度已用完，请更换有额度的密钥后重试。",
    );
  });

  it("turns Gemini authentication failures into the existing safe error", () => {
    const error = aiReviewProviderError(
      new GeminiProviderError(
        "invalid_key",
        503,
        "provider details must not escape",
      ),
    );

    expect(error.status).toBe(503);
    expect(error.code).toBe("ai_review_invalid_key");
    expect(error.message).toBe("AI 批改密钥无效，请更新密钥后重试。");
  });

  it("turns policy refusals into a stable response", () => {
    const error = aiReviewProviderError(
      new GeminiProviderError(
        "refused",
        502,
        "provider details must not escape",
      ),
    );

    expect(error.status).toBe(502);
    expect(error.code).toBe("ai_review_refused");
    expect(error.message).toBe("AI 未能处理这段内容，请修改后重试。");
  });

  it("does not expose arbitrary provider error details", () => {
    const error = aiReviewProviderError(
      new GeminiProviderError(
        "provider_error",
        502,
        "internal provider trace and documentation URL",
      ),
    );

    expect(error.status).toBe(502);
    expect(error.code).toBe("ai_review_provider_error");
    expect(error.message).toBe("AI 批改暂时不可用，请稍后再试。");
  });
});
