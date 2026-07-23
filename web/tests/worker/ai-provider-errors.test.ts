import { describe, expect, it } from "vitest";

import { aiProviderError } from "../../src/worker/ai-review/openielts";

describe("AI provider errors", () => {
  it("turns quota failures into a short learner-facing message", () => {
    const error = aiProviderError(429, {
      code: "insufficient_quota",
      message: "You exceeded your current quota.",
    });

    expect(error.status).toBe(503);
    expect(error.code).toBe("ai_review_quota_exhausted");
    expect(error.message).toBe(
      "AI 批改额度已用完，请更换有额度的密钥后重试。",
    );
  });

  it("does not expose arbitrary provider error details", () => {
    const error = aiProviderError(500, {
      message: "internal provider trace and documentation URL",
    });

    expect(error.status).toBe(502);
    expect(error.code).toBe("ai_review_provider_error");
    expect(error.message).toBe("AI 批改暂时不可用，请稍后再试。");
  });
});
