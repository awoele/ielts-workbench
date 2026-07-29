import { describe, expect, it } from "vitest";

import {
  EditorialArticleSummarySchema,
  EditorialAssetSchema,
  EditorialGenerationJobSchema,
  EditorialReaderDocumentSchema,
  EditorialSearchRequestSchema,
  EditorialSearchResultSchema,
} from "../../src/shared/editorial";

const discoveredAt = "2026-07-29T08:00:00.000Z";

describe("editorial cloud contracts", () => {
  it("accepts a bounded HTTPS discovery result", () => {
    expect(
      EditorialSearchResultSchema.parse({
        id: "result-01",
        title: "Cities rediscover shade",
        url: "https://example.org/features/city-shade",
        source: "Example Journal",
        snippet: "A short discovery snippet used to choose a source.",
        discovered_at: discoveredAt,
      }),
    ).toMatchObject({ id: "result-01", source: "Example Journal" });
  });

  it("rejects malformed, non-HTTPS, credential-bearing, and local URLs", () => {
    for (const url of [
      "not-a-url",
      "http://example.org/article",
      "https://user:pass@example.org/article",
      "https://localhost/article",
      "https://127.0.0.1/article",
    ]) {
      expect(
        EditorialSearchResultSchema.safeParse({
          id: "result-01",
          title: "Unsafe result",
          url,
          source: "Example",
          snippet: "Discovery snippet",
          discovered_at: discoveredAt,
        }).success,
      ).toBe(false);
    }
  });

  it("bounds query, result snippet, and requested page size", () => {
    expect(
      EditorialSearchRequestSchema.safeParse({ query: "climate", page_size: 10 })
        .success,
    ).toBe(true);
    expect(
      EditorialSearchRequestSchema.safeParse({ query: "x", page_size: 10 })
        .success,
    ).toBe(false);
    expect(
      EditorialSearchRequestSchema.safeParse({ query: "climate", page_size: 21 })
        .success,
    ).toBe(false);
    expect(
      EditorialSearchResultSchema.safeParse({
        id: "result-01",
        title: "Oversized",
        url: "https://example.org/article",
        source: "Example",
        snippet: "x".repeat(1_201),
        discovered_at: discoveredAt,
      }).success,
    ).toBe(false);
  });

  it("accepts only supported generation lifecycle states", () => {
    const job = {
      schema_version: "editorial-generation.v1",
      id: "generation-01",
      state: "running",
      source_url: "https://example.org/article",
      source_title: "An article",
      baseline_band: 6.5,
      learning_focus: null,
      article_slug: null,
      error: null,
      created_at: discoveredAt,
      updated_at: discoveredAt,
      completed_at: null,
    };
    expect(EditorialGenerationJobSchema.safeParse(job).success).toBe(true);
    expect(
      EditorialGenerationJobSchema.safeParse({ ...job, state: "paused" })
        .success,
    ).toBe(false);
  });

  it("requires complete bilingual reader sections and bounds source excerpts", () => {
    const document = {
      schema_version: "editorial-reader.v1",
      article_slug: "cities-rediscover-shade",
      source: {
        title: "Cities rediscover shade",
        url: "https://example.org/features/city-shade",
        publisher: "Example Journal",
        published_at: null,
      },
      title_en: "Cities Rediscover Shade",
      title_zh: "城市重新发现阴影",
      dek_zh: "一份围绕城市降温的双语学习刊物。",
      baseline_band: 6.5,
      sections: [
        {
          id: "section-01",
          heading_en: "A public-health tool",
          heading_zh: "公共健康工具",
          learning_text_en: "Urban shade can be studied as infrastructure.",
          learning_text_zh: "城市阴影可以作为基础设施来研究。",
          source_excerpt: "A short attributed excerpt.",
          analysis_zh: "留意 infrastructure 在抽象语境中的用法。",
        },
      ],
      vocabulary: [],
      generated_at: discoveredAt,
    };

    expect(EditorialReaderDocumentSchema.safeParse(document).success).toBe(true);
    expect(
      EditorialReaderDocumentSchema.safeParse({
        ...document,
        sections: [{ ...document.sections[0], heading_zh: "" }],
      }).success,
    ).toBe(false);
    expect(
      EditorialReaderDocumentSchema.safeParse({
        ...document,
        sections: [
          { ...document.sections[0], source_excerpt: "x".repeat(601) },
        ],
      }).success,
    ).toBe(false);
  });

  it("validates durable article and private asset metadata", () => {
    expect(
      EditorialArticleSummarySchema.safeParse({
        slug: "cities-rediscover-shade",
        title_en: "Cities Rediscover Shade",
        title_zh: "城市重新发现阴影",
        source_url: "https://example.org/features/city-shade",
        source_name: "Example Journal",
        status: "ready",
        generated_at: discoveredAt,
        updated_at: discoveredAt,
      }).success,
    ).toBe(true);
    expect(
      EditorialAssetSchema.safeParse({
        id: "asset-01",
        article_slug: "cities-rediscover-shade",
        kind: "image",
        object_key: "editorial/primary/cities-rediscover-shade/hero.webp",
        content_type: "image/webp",
        byte_size: 2_048,
        sha256: "a".repeat(64),
        created_at: discoveredAt,
      }).success,
    ).toBe(true);
  });
});
