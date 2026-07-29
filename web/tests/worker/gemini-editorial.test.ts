import { afterEach, describe, expect, it, vi } from "vitest";

import type { EditorialReaderDocument } from "../../src/shared/editorial";
import {
  deleteEditorialInteraction,
  EDITORIAL_GEMINI_MODEL,
  GEMINI_API_REVISION,
  getEditorialGeneration,
  startEditorialGeneration,
} from "../../src/worker/ai/gemini-editorial";
import { GeminiProviderError } from "../../src/worker/ai/gemini";

const sourceUrl = "https://example.org/features/city-shade";
const generatedAt = "2026-07-29T08:00:00.000Z";

function readerDocument(): EditorialReaderDocument {
  const section = (index: number) => ({
    id: `section-${index}`,
    kicker_en: `Chapter ${index}`,
    heading_en: `Chapter heading ${index}`,
    heading_zh: `章节标题 ${index}`,
    entries: [
      {
        id: `entry-${index}`,
        learning_text_en: `A faithful learning rewrite for chapter ${index}.`,
        learning_text_zh: `第 ${index} 章的忠实学习改写。`,
        source_excerpt: index === 1 ? "A short attributed excerpt." : null,
        language_note_zh: "说明一个值得学习的语言点。",
        writing_note_zh: "说明这一段的写作组织作用。",
      },
    ],
  });
  const sections = [1, 2, 3, 4].map(section);
  return {
    schema_version: "editorial-reader.v1",
    article_slug: "cities-rediscover-shade",
    source: {
      title: "Cities rediscover shade",
      url: sourceUrl,
      canonical_url: sourceUrl,
      publisher: "Example Journal",
      author: null,
      published_at: null,
      citation: "Example Journal, Cities rediscover shade.",
    },
    title_en: "Cities Rediscover Shade",
    title_zh: "城市重新发现阴影",
    dek_zh: "一份围绕城市降温的双语学习刊物。",
    baseline_band: 6.5,
    level_note_zh: "适合雅思 6.5 左右学习者精读。",
    toolkit: [
      {
        id: "tool-debate",
        label_en: "Debate",
        title_zh: "先看争议",
        body_zh: "辨认文章如何组织不同观点。",
      },
      {
        id: "tool-evidence",
        label_en: "Evidence",
        title_zh: "追踪证据",
        body_zh: "区分来源事实与作者判断。",
      },
    ],
    sections,
    article_map: sections.map((item, index) => ({
      section_id: item.id,
      role_zh: index === 0 ? "建立论点" : "推进论证",
      key_point_zh: `第 ${index + 1} 章的核心信息。`,
    })),
    expression_bank: [
      {
        id: "expression-01",
        kind: "phrase",
        target: "public-health infrastructure",
        meaning_zh: "公共健康基础设施",
        usage_zh: "用于连接环境设计与健康结果。",
        source_entry_id: "entry-1",
      },
    ],
    generated_at: generatedAt,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gemini editorial background interactions", () => {
  it("starts a stored background URL Context interaction with structured output", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        id: "interaction-01",
        model: EDITORIAL_GEMINI_MODEL,
        status: "in_progress",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      startEditorialGeneration(
        {
          sourceUrl,
          sourceTitle: "Cities rediscover shade",
          baselineBand: 6.5,
          learningFocus: "argument structure",
        },
        { GEMINI_API_KEY: "test-gemini-key" },
      ),
    ).resolves.toEqual({
      interactionId: "interaction-01",
      state: "running",
      model: EDITORIAL_GEMINI_MODEL,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    const headers = new Headers(init.headers);
    expect(headers.get("x-goog-api-key")).toBe("test-gemini-key");
    expect(headers.get("Api-Revision")).toBe(GEMINI_API_REVISION);
    expect(headers.get("Authorization")).toBeNull();

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: EDITORIAL_GEMINI_MODEL,
      background: true,
      store: true,
      tools: [{ type: "url_context" }],
      response_format: {
        type: "text",
        mime_type: "application/json",
      },
    });
    expect(JSON.stringify(body)).toContain(sourceUrl);
    expect(JSON.stringify(body)).not.toContain("google_search");
    expect(body).toHaveProperty("response_format.schema");
  });

  it("maps an in-progress poll without fabricating a document", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          id: "interaction-01",
          model: EDITORIAL_GEMINI_MODEL,
          status: "in_progress",
          steps: [],
        }),
      ),
    );

    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).resolves.toEqual({
      interactionId: "interaction-01",
      state: "running",
      model: EDITORIAL_GEMINI_MODEL,
      document: null,
    });
  });

  it("validates and returns the completed bilingual reader", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          id: "interaction-01",
          model: EDITORIAL_GEMINI_MODEL,
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                { type: "text", text: JSON.stringify(readerDocument()) },
              ],
            },
          ],
        }),
      ),
    );

    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).resolves.toMatchObject({
      state: "succeeded",
      document: { article_slug: "cities-rediscover-shade" },
    });
  });

  it("rejects malformed output and source excerpts longer than 25 words", async () => {
    const document = readerDocument();
    document.sections[0]!.entries[0]!.source_excerpt = Array.from(
      { length: 26 },
      () => "word",
    ).join(" ");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          id: "interaction-01",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [{ type: "text", text: JSON.stringify(document) }],
            },
          ],
        }),
      ),
    );

    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({ kind: "invalid_response", status: 502 });
  });

  it("maps policy refusal, provider failure, and timeout without provider details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        jsonResponse({
          id: "interaction-01",
          status: "failed",
          error: {
            code: "content_blocked",
            message: "private provider diagnostics",
          },
        }),
      ),
    );
    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({
      kind: "refused",
      message: "Gemini declined to process this content.",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "service_unavailable", message: "private" } },
          503,
        ),
      ),
    );
    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({ kind: "provider_error" });

    const timeout = new Error("private transport details");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(timeout));
    await expect(
      getEditorialGeneration("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({
      kind: "timeout",
      message: "Gemini response timed out.",
    });
  });

  it("deletes a terminal interaction and validates the path identifier", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      deleteEditorialInteraction("interaction-01", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions/interaction-01",
    );
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("Api-Revision")).toBe(
      GEMINI_API_REVISION,
    );

    await expect(
      deleteEditorialInteraction("../escape", {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toBeInstanceOf(GeminiProviderError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("requires a configured server key", async () => {
    await expect(
      startEditorialGeneration(
        {
          sourceUrl,
          sourceTitle: "Cities rediscover shade",
          baselineBand: 6.5,
          learningFocus: null,
        },
        {},
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });
  });
});
