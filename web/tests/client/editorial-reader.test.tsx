import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../src/client/api/client";
import type {
  EditorialArticleResponse,
  EditorialClient,
} from "../../src/client/editorial/api";
import { editorialApi } from "../../src/client/editorial/api";
import { EditorialReaderPage } from "../../src/client/pages/EditorialReaderPage";
import { ReviewIndexPage } from "../../src/client/pages/review/ReviewIndexPage";
import {
  createVocabularyWorkspaceStore,
  type VocabularyWorkspaceStore,
} from "../../src/client/vocabulary/workspace";

const NOW = "2026-07-29T08:00:00.000Z";
const SOURCE_URL = "https://example.com/features/city-gardens";

const response: EditorialArticleResponse = {
  schema_version: "editorial-article.v1",
  article: {
    slug: "city-gardens",
    title_en: "Gardens Above the Street",
    title_zh: "街道上方的花园",
    source_url: SOURCE_URL,
    source_name: "Example Review",
    status: "ready",
    generated_at: NOW,
    updated_at: NOW,
  },
  document: {
    schema_version: "editorial-reader.v1",
    article_slug: "city-gardens",
    source: {
      title: "The People Cultivating Rooftop Gardens",
      url: SOURCE_URL,
      canonical_url: SOURCE_URL,
      publisher: "Example Review",
      author: "Ada Green",
      published_at: "2026-07-20T10:00:00.000Z",
      citation: "Ada Green, Example Review, 20 July 2026.",
    },
    title_en: "Gardens Above the Street",
    title_zh: "街道上方的花园",
    dek_zh: "城市居民如何把闲置屋顶变成共同维护的公共空间。",
    baseline_band: 5.5,
    level_note_zh: "适合练习环境与城市生活主题的论证表达。",
    toolkit: [
      {
        id: "tool-context",
        label_en: "CONTEXT",
        title_zh: "先看背景",
        body_zh: "留意社区为何需要额外的绿色空间。",
      },
      {
        id: "tool-claim",
        label_en: "CLAIM",
        title_zh: "追踪主张",
        body_zh: "区分受访者经验与作者的总体判断。",
      },
    ],
    sections: [
      {
        id: "section-one",
        kicker_en: "01 / SHARED SPACE",
        heading_en: "A garden built together",
        heading_zh: "共同建成的花园",
        entries: [
          {
            id: "entry-one",
            learning_text_en:
              "Residents cultivate vegetables on a roof that once stood empty.",
            learning_text_zh: "居民在曾经闲置的屋顶上种植蔬菜。",
            source_excerpt: "a roof that once stood empty",
            language_note_zh: "cultivate 强调持续投入地培育。",
            writing_note_zh: "可用 once stood empty 对比空间改造前后。",
          },
          {
            id: "entry-two",
            learning_text_en:
              "The shared work also creates a stronger sense of belonging.",
            learning_text_zh: "共同劳动也带来了更强的归属感。",
            source_excerpt: null,
            language_note_zh: "a sense of belonging 是社会类写作常用搭配。",
            writing_note_zh: "also 可连接环境收益与社会收益。",
          },
        ],
      },
    ],
    article_map: [
      {
        section_id: "section-one",
        role_zh: "提出案例",
        key_point_zh: "屋顶花园同时创造食物与社区连接。",
      },
    ],
    expression_bank: [
      {
        id: "expression-cultivate",
        kind: "word",
        target: "cultivate",
        meaning_zh: "培育；耕作",
        usage_zh: "既可用于植物，也可用于能力或关系。",
        source_entry_id: "entry-one",
      },
      {
        id: "expression-belonging",
        kind: "phrase",
        target: "a sense of belonging",
        meaning_zh: "归属感",
        usage_zh: "适合社会、社区与教育主题。",
        source_entry_id: "entry-two",
      },
      {
        id: "expression-sentence",
        kind: "sentence",
        target: "The shared work creates a stronger sense of belonging.",
        meaning_zh: "共同劳动带来了更强的归属感。",
        usage_zh: "可用于说明共同活动产生的社会影响。",
        source_entry_id: "entry-two",
      },
    ],
    generated_at: NOW,
  },
  assets: [
    {
      id: "asset-image-1",
      article_slug: "city-gardens",
      kind: "image",
      object_key: "editorial/account/city-gardens/roof.jpg",
      content_type: "image/jpeg",
      byte_size: 2048,
      sha256: "a".repeat(64),
      created_at: NOW,
    },
    {
      id: "asset-pdf-1",
      article_slug: "city-gardens",
      kind: "pdf",
      object_key: "editorial/account/city-gardens/source.pdf",
      content_type: "application/pdf",
      byte_size: 4096,
      sha256: "b".repeat(64),
      created_at: NOW,
    },
    {
      id: "asset-html-1",
      article_slug: "city-gardens",
      kind: "attachment",
      object_key: "editorial/account/city-gardens/mobile.html",
      content_type: "text/html",
      byte_size: 1024,
      sha256: "c".repeat(64),
      created_at: NOW,
    },
  ],
};

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

function createClient(overrides: Partial<EditorialClient> = {}): EditorialClient {
  return {
    search: vi.fn(async () => ({
      schema_version: "editorial-search.v1" as const,
      query: "city gardens",
      results: [],
    })),
    createGeneration: vi.fn(async () => {
      throw new Error("not used");
    }),
    getGeneration: vi.fn(async () => {
      throw new Error("not used");
    }),
    listArticles: vi.fn(async () => ({
      schema_version: "editorial-article-list.v1" as const,
      articles: [response.article],
    })),
    getArticle: vi.fn(async () => response),
    deleteArticle: vi.fn(async () => undefined),
    ...overrides,
  };
}

function createVocabularyStore(): VocabularyWorkspaceStore {
  return createVocabularyWorkspaceStore(new MemoryStorage());
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("editorial article client", () => {
  it("loads and deletes through fixed same-origin article paths", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : new Response(JSON.stringify(response), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(editorialApi.getArticle("city-gardens")).resolves.toEqual(
      response,
    );
    await editorialApi.deleteArticle("city-gardens");

    expect(fetchMock.mock.calls.map(([path]) => String(path))).toEqual([
      "/api/v1/editorial/articles/city-gardens",
      "/api/v1/editorial/articles/city-gardens",
    ]);
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("DELETE");
    expect(
      fetchMock.mock.calls.every(
        ([, init]) => init?.credentials === "same-origin",
      ),
    ).toBe(true);
  });
});

describe("editorial reader", () => {
  it("loads one aligned bilingual document in English-then-Chinese order", async () => {
    const pending = deferred<EditorialArticleResponse>();
    const client = createClient({ getArticle: vi.fn(() => pending.promise) });
    const { container } = render(
      <EditorialReaderPage
        slug="city-gardens"
        client={client}
        vocabularyStore={createVocabularyStore()}
      />,
    );

    expect(screen.getByText("正在打开外刊")).toHaveAttribute("aria-busy", "true");
    pending.resolve(response);

    expect(
      await screen.findByRole("heading", { name: "Gardens Above the Street" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "街道上方的花园" })).toBeVisible();
    expect(screen.getByText(response.document.source.citation)).toBeVisible();
    expect(screen.getByText("Reading Toolkit")).toBeVisible();
    expect(screen.getByText("Article Map")).toBeVisible();
    expect(screen.getByText("Expression Bank")).toBeVisible();
    const hero = container.querySelector(
      ".editorial-reader__hero[data-media-placeholder='true']",
    );
    expect(hero).toBeInTheDocument();
    expect(hero?.querySelector("img")).toBeNull();

    const columns = Array.from(
      container.querySelectorAll<HTMLElement>("[data-reader-column]"),
    ).slice(0, 2);
    expect(columns.map((column) => column.dataset.readerColumn)).toEqual([
      "english",
      "chinese",
    ]);
    expect(columns[0]).toHaveAttribute("lang", "en");
    expect(columns[1]).toHaveAttribute("lang", "zh-CN");
  });

  it("uses a safe unavailable state without exposing internal errors", async () => {
    const client = createClient({
      getArticle: vi.fn(async () => {
        throw new ApiError(
          404,
          "editorial_article_not_found",
          "Internal storage detail",
        );
      }),
    });
    render(
      <EditorialReaderPage
        slug="missing-issue"
        client={client}
        vocabularyStore={createVocabularyStore()}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "这篇外刊不存在或已被删除。",
    );
    expect(screen.queryByText("Internal storage detail")).toBeNull();
    expect(screen.getByRole("link", { name: "返回我的外刊" })).toHaveAttribute(
      "href",
      "/library/editorial",
    );
  });

  it("saves an expression with source provenance and makes it immediately due", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(NOW));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vocabularyStore = createVocabularyStore();
    render(
      <EditorialReaderPage
        slug="city-gardens"
        client={createClient()}
        vocabularyStore={vocabularyStore}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "保存到复习：cultivate" }),
    );

    const [card] = vocabularyStore.load().cards;
    expect(card).toMatchObject({
      kind: "word",
      target: "cultivate",
      meaning_zh: "培育；耕作",
      source_excerpt: "cultivate",
      common_confusion: "既可用于植物，也可用于能力或关系。",
      source: {
        kind: "editorial-paragraph",
        articleSlug: "city-gardens",
        paragraphId: "entry-one",
        sourceUrl: SOURCE_URL,
      },
    });
    expect(Date.parse(card!.due_at)).toBeGreaterThanOrEqual(Date.parse(NOW));
    expect(Date.parse(card!.due_at)).toBeLessThan(Date.parse(NOW) + 1_000);
    expect(screen.getByRole("status")).toHaveTextContent("已保存到复习");

    cleanup();
    render(
      <ReviewIndexPage
        now={card!.due_at}
        vocabularyStore={vocabularyStore}
      />,
    );
    expect(screen.getByRole("link", { name: /cultivate/ })).toHaveAttribute(
      "href",
      "/review/vocabulary",
    );
  });

  it("recognizes an existing normalized expression and does not duplicate it", async () => {
    const store = createVocabularyStore();
    store.addCards({
      kind: "word",
      target: " Cultivate ",
      meaning_zh: "培育",
      origin: "manual",
    });
    render(
      <EditorialReaderPage
        slug="city-gardens"
        client={createClient()}
        vocabularyStore={store}
      />,
    );

    const saved = await screen.findByRole("button", {
      name: "已保存：cultivate",
    });
    expect(saved).toBeDisabled();
    expect(store.load().cards).toHaveLength(1);
  });

  it("exposes only same-origin asset URLs and never embeds external pages", async () => {
    const { container } = render(
      <EditorialReaderPage
        slug="city-gardens"
        client={createClient()}
        vocabularyStore={createVocabularyStore()}
      />,
    );

    await screen.findByRole("heading", { name: "Gardens Above the Street" });
    expect(screen.getByRole("img", { name: /图片 1/ })).toHaveAttribute(
      "src",
      "/api/v1/editorial/articles/city-gardens/assets/asset-image-1",
    );
    expect(screen.getByRole("link", { name: "查看 PDF 1" })).toHaveAttribute(
      "href",
      "/api/v1/editorial/articles/city-gardens/assets/asset-pdf-1",
    );
    expect(screen.getByRole("link", { name: "下载 HTML 1" })).toHaveAttribute(
      "href",
      "/api/v1/editorial/articles/city-gardens/assets/asset-html-1",
    );
    expect(screen.getByRole("link", { name: "下载 HTML 1" })).toHaveAttribute(
      "download",
    );
    expect(container.querySelector("iframe")).toBeNull();
    expect(container).not.toHaveTextContent("editorial/account/city-gardens");
  });

  it("requires inline confirmation before deleting and returns to the library", async () => {
    const user = userEvent.setup();
    const deleteArticle = vi.fn(async () => undefined);
    const onDeleted = vi.fn();
    const client = createClient({ deleteArticle });
    render(
      <EditorialReaderPage
        slug="city-gardens"
        client={client}
        vocabularyStore={createVocabularyStore()}
        onDeleted={onDeleted}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "删除外刊" }));
    expect(deleteArticle).not.toHaveBeenCalled();
    expect(screen.getByText("删除后无法恢复。确认删除？")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "取消删除" }));
    expect(screen.queryByText("删除后无法恢复。确认删除？")).toBeNull();

    await user.click(screen.getByRole("button", { name: "删除外刊" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() =>
      expect(deleteArticle).toHaveBeenCalledWith(
        "city-gardens",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});
