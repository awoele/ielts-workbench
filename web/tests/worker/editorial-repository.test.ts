import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import type {
  EditorialGenerationRequest,
  EditorialReaderDocument,
  EditorialSearchResponse,
} from "../../src/shared/editorial";
import {
  EditorialRepository,
  type StoredEditorialSearchResult,
} from "../../src/worker/db/editorial-repository";

interface EditorialRepositoryTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as EditorialRepositoryTestEnv;
const owner = "primary";
const otherOwner = "secondary";
const sourceUrl = "https://example.org/features/city-shade";
const discoveredAt = "2026-07-29T08:00:00.000Z";
const now = new Date("2026-07-29T08:00:01.000Z");
const request: EditorialGenerationRequest = {
  result_id: "search-city-shade",
  baseline_band: 6.5,
  learning_focus: "argument structure",
};

function searchResponse(
  id = request.result_id,
  url = sourceUrl,
): EditorialSearchResponse {
  return {
    schema_version: "editorial-search.v1",
    query: "urban climate",
    results: [
      {
        id,
        title: "Cities rediscover shade",
        url,
        source: "Example Journal",
        snippet: "How public shade is returning to city planning.",
        discovered_at: discoveredAt,
      },
    ],
  };
}

function readerDocument(
  slug = "cities-rediscover-shade",
  url = sourceUrl,
  generatedAt = "2026-07-29T08:05:00.000Z",
): EditorialReaderDocument {
  return {
    schema_version: "editorial-reader.v1",
    article_slug: slug,
    source: {
      title: "Cities rediscover shade",
      url,
      canonical_url: url,
      publisher: "Example Journal",
      author: null,
      published_at: null,
      citation: "Example Journal, Cities rediscover shade.",
    },
    title_en: "Cities Rediscover Shade",
    title_zh: "城市重新发现阴影",
    dek_zh: "一份关于城市降温的双语学习刊物。",
    baseline_band: 6.5,
    level_note_zh: "适合雅思六点五分左右学习者精读。",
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
    sections: [
      {
        id: "section-1",
        kicker_en: "Context",
        heading_en: "The return of shade",
        heading_zh: "阴影回归",
        entries: [
          {
            id: "entry-1",
            learning_text_en: "Cities are treating shade as infrastructure.",
            learning_text_zh: "城市正把遮阴视为基础设施。",
            source_excerpt: "Shade is public infrastructure.",
            language_note_zh: "学习 treat A as B 结构。",
            writing_note_zh: "用主题句先建立论点。",
          },
        ],
      },
    ],
    article_map: [
      {
        section_id: "section-1",
        role_zh: "建立背景",
        key_point_zh: "遮阴从装饰变成基础设施。",
      },
    ],
    expression_bank: [
      {
        id: "expression-1",
        kind: "phrase",
        target: "public infrastructure",
        meaning_zh: "公共基础设施",
        usage_zh: "用于讨论公共服务。",
        source_entry_id: "entry-1",
      },
    ],
    generated_at: generatedAt,
  };
}

async function storedResult(
  repository: EditorialRepository,
  ownerId = owner,
  response = searchResponse(),
): Promise<StoredEditorialSearchResult> {
  await repository.saveSearchResponse(ownerId, response, now);
  const lookup = await repository.findSearchResult(
    ownerId,
    response.results[0]!.id,
    now,
  );
  expect(lookup.state).toBe("found");
  if (lookup.state !== "found") throw new Error("expected stored result");
  return lookup.result;
}

async function complete(
  repository: EditorialRepository,
  options: {
    generationId: string;
    result: StoredEditorialSearchResult;
    document: EditorialReaderDocument;
    completedAt: Date;
  },
) {
  const queued = await repository.createGeneration(
    owner,
    options.result,
    { ...request, result_id: options.result.id },
    now,
    options.generationId,
  );
  await repository.markGenerationRunning(
    owner,
    queued.job.id,
    `interaction-${options.generationId}`,
    now,
  );
  const slug = await repository.resolveArticleSlug(
    owner,
    options.document.article_slug,
    options.document.source.canonical_url,
  );
  const document = { ...options.document, article_slug: slug };
  return repository.completeGeneration(
    owner,
    queued.job.id,
    document,
    {
      objectKey: `editorial/${owner}/${slug}/reader.v1.json`,
      contentType: "application/json",
      byteSize: 512,
      sha256: "a".repeat(64),
    },
    options.completedAt,
  );
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM editorial_assets"),
    testEnv.DB.prepare("DELETE FROM editorial_documents"),
    testEnv.DB.prepare("DELETE FROM editorial_generations"),
    testEnv.DB.prepare("DELETE FROM editorial_articles"),
    testEnv.DB.prepare("DELETE FROM editorial_search_results"),
  ]);
});

describe("EditorialRepository search results", () => {
  it("isolates results by owner and expires temporary discovery rows", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    await storedResult(repository);

    await expect(
      repository.findSearchResult(otherOwner, request.result_id, now),
    ).resolves.toEqual({ state: "missing", result: null });
    await expect(
      repository.findSearchResult(
        owner,
        request.result_id,
        new Date(now.getTime() + 31 * 60 * 1000),
      ),
    ).resolves.toEqual({ state: "expired", result: null });
  });

  it("refreshes a repeated provider result without duplicating it", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    await repository.saveSearchResponse(owner, searchResponse(), now);
    await repository.saveSearchResponse(
      owner,
      {
        ...searchResponse(),
        query: "climate adaptation",
        results: [
          {
            ...searchResponse().results[0]!,
            snippet: "A refreshed source summary.",
          },
        ],
      },
      new Date(now.getTime() + 5_000),
    );

    const rows = await testEnv.DB.prepare(
      "SELECT query, snippet FROM editorial_search_results WHERE owner_id = ?",
    )
      .bind(owner)
      .all<{ query: string; snippet: string }>();
    expect(rows.results).toEqual([
      {
        query: "climate adaptation",
        snippet: "A refreshed source summary.",
      },
    ]);
  });
});

describe("EditorialRepository generation lifecycle", () => {
  it("keeps lifecycle transitions recoverable and stores only safe failures", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const result = await storedResult(repository);
    const queued = await repository.createGeneration(
      owner,
      result,
      request,
      now,
      "generation-failure",
    );
    expect(queued.job.state).toBe("queued");
    expect(queued.providerInteractionId).toBeNull();

    const running = await repository.markGenerationRunning(
      owner,
      queued.job.id,
      "interaction-failure",
      new Date(now.getTime() + 1_000),
    );
    expect(running).toMatchObject({
      job: { state: "running" },
      providerInteractionId: "interaction-failure",
    });

    const failed = await repository.markGenerationFailed(
      owner,
      queued.job.id,
      {
        code: "gemini_refused",
        message: "Gemini declined to process this content.",
        retryable: false,
      },
      new Date(now.getTime() + 2_000),
    );
    expect(failed.job).toMatchObject({
      state: "failed",
      error: {
        code: "gemini_refused",
        message: "Gemini declined to process this content.",
        retryable: false,
      },
    });
    expect(JSON.stringify(failed)).not.toContain("private provider trace");

    await repository.clearProviderInteraction(
      owner,
      queued.job.id,
      "interaction-failure",
    );
    await expect(repository.findGeneration(owner, queued.job.id)).resolves.toMatchObject({
      providerInteractionId: null,
    });
  });

  it("reuses one article for repeated generation of the same canonical source", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const firstResult = await storedResult(repository);
    const first = await complete(repository, {
      generationId: "generation-one",
      result: firstResult,
      document: readerDocument(),
      completedAt: new Date("2026-07-29T08:05:00.000Z"),
    });
    expect(first.job).toMatchObject({
      state: "succeeded",
      article_slug: "cities-rediscover-shade",
    });

    const secondResult = await storedResult(
      repository,
      owner,
      searchResponse("search-city-shade-repeat"),
    );
    const requested = readerDocument("another-generated-slug");
    expect(
      await repository.resolveArticleSlug(
        owner,
        requested.article_slug,
        requested.source.canonical_url,
      ),
    ).toBe("cities-rediscover-shade");
    await complete(repository, {
      generationId: "generation-two",
      result: secondResult,
      document: requested,
      completedAt: new Date("2026-07-29T09:05:00.000Z"),
    });

    const articles = await repository.listArticles(owner);
    expect(articles).toHaveLength(1);
    expect(articles[0]).toMatchObject({
      slug: "cities-rediscover-shade",
      status: "ready",
    });
    const documentRows = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM editorial_documents WHERE owner_id = ?",
    )
      .bind(owner)
      .first<{ count: number }>();
    expect(documentRows?.count).toBe(1);
  });
});

describe("EditorialRepository article reads and deletion", () => {
  it("lists newest articles first and never crosses owner scope", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const firstResult = await storedResult(repository);
    await complete(repository, {
      generationId: "generation-older",
      result: firstResult,
      document: readerDocument(),
      completedAt: new Date("2026-07-29T08:05:00.000Z"),
    });
    const secondUrl = "https://example.org/features/living-roofs";
    const secondResult = await storedResult(
      repository,
      owner,
      searchResponse("search-living-roofs", secondUrl),
    );
    await complete(repository, {
      generationId: "generation-newer",
      result: secondResult,
      document: readerDocument(
        "living-roofs",
        secondUrl,
        "2026-07-29T09:05:00.000Z",
      ),
      completedAt: new Date("2026-07-29T09:05:00.000Z"),
    });

    await expect(repository.listArticles(owner)).resolves.toMatchObject([
      { slug: "living-roofs" },
      { slug: "cities-rediscover-shade" },
    ]);
    await expect(repository.listArticles(otherOwner)).resolves.toEqual([]);
    await expect(
      repository.getArticle(otherOwner, "living-roofs"),
    ).resolves.toBeNull();
  });

  it("prepares object deletion before removing metadata and is idempotently safe", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const result = await storedResult(repository);
    await complete(repository, {
      generationId: "generation-delete",
      result,
      document: readerDocument(),
      completedAt: new Date("2026-07-29T08:05:00.000Z"),
    });

    await expect(
      repository.prepareArticleDeletion(owner, "cities-rediscover-shade"),
    ).resolves.toMatchObject({
      objectKeys: [
        "editorial/primary/cities-rediscover-shade/reader.v1.json",
      ],
    });
    await expect(
      repository.deleteArticle(otherOwner, "cities-rediscover-shade"),
    ).resolves.toBe(false);
    await expect(
      repository.deleteArticle(owner, "cities-rediscover-shade"),
    ).resolves.toBe(true);
    await expect(
      repository.deleteArticle(owner, "cities-rediscover-shade"),
    ).resolves.toBe(false);
    await expect(
      repository.getArticle(owner, "cities-rediscover-shade"),
    ).resolves.toBeNull();
    await expect(
      repository.findGeneration(owner, "generation-delete"),
    ).resolves.toBeNull();
  });
});

describe("EditorialRepository legacy imports", () => {
  it("idempotently upserts one ready private article and keeps owner scope", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const document = readerDocument("legacy-city-shade");
    const input = {
      document,
      documentObject: {
        objectKey: "editorial/primary/legacy-city-shade/reader.v1.json",
        contentType: "application/json",
        byteSize: 1_024,
        sha256: "c".repeat(64),
      },
      assets: [
        {
          id: "legacy-asset-01",
          article_slug: "legacy-city-shade",
          kind: "pdf" as const,
          object_key: "editorial/primary/legacy-city-shade/source.pdf",
          content_type: "application/pdf",
          byte_size: 4_096,
          sha256: "d".repeat(64),
          created_at: "2026-07-29T08:00:00.000Z",
        },
      ],
    };

    const first = await repository.importReadyArticle(
      owner,
      input,
      new Date("2026-07-29T10:00:00.000Z"),
    );
    const retry = await repository.importReadyArticle(
      owner,
      input,
      new Date("2026-07-29T10:01:00.000Z"),
    );
    expect(first.article.slug).toBe("legacy-city-shade");
    expect(retry).toMatchObject({
      article: { slug: "legacy-city-shade", status: "ready" },
      document: {
        objectKey: "editorial/primary/legacy-city-shade/reader.v1.json",
      },
      assets: [
        {
          id: "legacy-asset-01",
          object_key: "editorial/primary/legacy-city-shade/source.pdf",
        },
      ],
    });
    const counts = await testEnv.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM editorial_articles WHERE owner_id = ?) AS articles,
         (SELECT COUNT(*) FROM editorial_documents WHERE owner_id = ?) AS documents,
         (SELECT COUNT(*) FROM editorial_assets WHERE owner_id = ?) AS assets`,
    )
      .bind(owner, owner, owner)
      .first<{ articles: number; documents: number; assets: number }>();
    expect(counts).toEqual({ articles: 1, documents: 1, assets: 1 });
    await expect(repository.listArticles(otherOwner)).resolves.toEqual([]);
    await expect(
      repository.getArticle(otherOwner, "legacy-city-shade"),
    ).resolves.toBeNull();
  });

  it("rejects asset metadata outside the owned article prefix", async () => {
    const repository = new EditorialRepository(testEnv.DB);
    const document = readerDocument("legacy-city-shade");
    await expect(
      repository.importReadyArticle(owner, {
        document,
        documentObject: {
          objectKey: "editorial/primary/legacy-city-shade/reader.v1.json",
          contentType: "application/json",
          byteSize: 1_024,
          sha256: "c".repeat(64),
        },
        assets: [
          {
            id: "legacy-asset-escape",
            article_slug: "legacy-city-shade",
            kind: "image",
            object_key: "editorial/secondary/legacy-city-shade/hero.webp",
            content_type: "image/webp",
            byte_size: 512,
            sha256: "e".repeat(64),
            created_at: "2026-07-29T08:00:00.000Z",
          },
        ],
      }),
    ).rejects.toThrow("outside the owned article");
    await expect(repository.listArticles(owner)).resolves.toEqual([]);
  });
});
