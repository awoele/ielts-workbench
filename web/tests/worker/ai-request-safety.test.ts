import { afterEach, describe, expect, it, vi } from "vitest";

import { VocabularyExtractionRequestSchema } from "../../src/shared/vocabulary";
import {
  OPENAI_REQUEST_TIMEOUT_MS as REVIEW_TIMEOUT_MS,
  evaluateOpenIelts,
} from "../../src/worker/ai-review/openielts";
import {
  OPENAI_REQUEST_TIMEOUT_MS as VOCABULARY_TIMEOUT_MS,
  extractVocabulary,
} from "../../src/worker/vocabulary/extract";

const MATERIAL =
  "Researchers carried out a carefully controlled field trial before publishing the final report. The findings were useful for later policy discussions.";

function vocabularyItem(overrides: Record<string, unknown> = {}) {
  return {
    kind: "phrase",
    target: "carried out",
    meaning_en: "performed or completed a task",
    meaning_zh: "开展；执行",
    source_excerpt: "carried out a carefully controlled field trial",
    example: "The team carried out a second survey in May.",
    collocations: ["carry out research", "carry out a survey"],
    common_confusion: "Do not confuse it with carry on, meaning continue.",
    recall_prompt: "Use carried out to describe a research activity.",
    ...overrides,
  };
}

function vocabularyInput() {
  return VocabularyExtractionRequestSchema.parse({
    baseline_band: 6,
    text: MATERIAL,
    max_items: 5,
  });
}

function successfulResponse(output: unknown): Response {
  return new Response(
    JSON.stringify({
      output_text: JSON.stringify(output),
      usage: { input_tokens: 80, output_tokens: 120, total_tokens: 200 },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AI request safety", () => {
  it("accepts an untitled material, defaults item count, and caps it at 12", () => {
    const parsed = VocabularyExtractionRequestSchema.parse({
      baseline_band: 5.5,
      text: MATERIAL,
    });

    expect(parsed.material_title).toBeUndefined();
    expect(parsed.max_items).toBe(10);
    expect(
      VocabularyExtractionRequestSchema.safeParse({
        baseline_band: 5.5,
        text: MATERIAL,
        max_items: 13,
      }).success,
    ).toBe(false);
  });

  it("does not store vocabulary requests and keeps only unique source-backed cards", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successfulResponse({
        items: [
          vocabularyItem(),
          vocabularyItem({ target: "  CARRIED   OUT  " }),
          vocabularyItem({
            target: "invented phrase",
            source_excerpt: "This excerpt was never in the material.",
          }),
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await extractVocabulary(vocabularyInput(), {
      OPENAI_API_KEY: "test-key",
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.target).toBe("carried out");
    expect(VOCABULARY_TIMEOUT_MS).toBe(55_000);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.store).toBe(false);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects vocabulary output when no excerpt can be verified against the source", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        successfulResponse({
          items: [
            vocabularyItem({
              source_excerpt: "This excerpt was never in the material.",
            }),
          ],
        }),
      ),
    );

    await expect(
      extractVocabulary(vocabularyInput(), { OPENAI_API_KEY: "test-key" }),
    ).rejects.toMatchObject({
      status: 502,
      code: "vocabulary_extraction_invalid_response",
    });
  });

  it("maps vocabulary provider timeouts to a stable learner-facing error", async () => {
    const timeout = new Error("provider details must not escape");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(
      extractVocabulary(vocabularyInput(), { OPENAI_API_KEY: "test-key" }),
    ).rejects.toMatchObject({
      status: 504,
      code: "vocabulary_extraction_timeout",
      message: "AI 摘录响应超时，请稍后重试。",
    });
  });

  it("does not store AI review requests and attaches the 55 second timeout", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      successfulResponse({
        estimated_band: 6.5,
        confidence: "medium",
        summary: "The response is clear but needs fuller support.",
        criteria: [],
        strengths: ["Clear position"],
        improvements: [],
        word_count: 12,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await evaluateOpenIelts(
      {
        kind: "writing_task_2",
        question: "Discuss both views and give your opinion.",
        response: "Public transport is useful, but cities also need safe roads.",
      },
      { OPENAI_API_KEY: "test-key" },
    );

    expect(REVIEW_TIMEOUT_MS).toBe(55_000);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.store).toBe(false);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps AI review timeouts to a stable learner-facing error", async () => {
    const timeout = new Error("provider details must not escape");
    timeout.name = "AbortError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(
      evaluateOpenIelts(
        {
          kind: "writing_task_2",
          question: "Discuss both views and give your opinion.",
          response: "Public transport is useful, but cities also need safe roads.",
        },
        { OPENAI_API_KEY: "test-key" },
      ),
    ).rejects.toMatchObject({
      status: 504,
      code: "ai_review_timeout",
      message: "AI 批改响应超时，请稍后重试。",
    });
  });

  it("maps a non-JSON AI review provider response to a stable 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("upstream html", { status: 502 })),
    );

    await expect(
      evaluateOpenIelts(
        {
          kind: "writing_task_2",
          question: "Discuss both views and give your opinion.",
          response: "Public transport is useful, but cities also need safe roads.",
        },
        { OPENAI_API_KEY: "test-key" },
      ),
    ).rejects.toMatchObject({
      status: 502,
      code: "ai_review_invalid_response",
    });
  });
});
