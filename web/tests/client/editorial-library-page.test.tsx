import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  EditorialArticleSummary,
  EditorialGenerationJob,
  EditorialSearchResponse,
} from "../../src/shared/editorial";
import {
  EDITORIAL_ACTIVE_JOB_STORAGE_KEY,
  type EditorialJobStorage,
} from "../../src/client/editorial/state";
import {
  editorialApi,
  type EditorialClient,
} from "../../src/client/editorial/api";
import { ApiError } from "../../src/client/api/client";
import { EditorialLibraryPage } from "../../src/client/pages/EditorialLibraryPage";

const NOW = "2026-07-29T08:00:00.000Z";

const result = {
  id: "result-urban-gardens",
  title: "How Cities Are Growing Upward",
  url: "https://example.com/features/urban-gardens",
  source: "Example Review",
  snippet:
    "A reported feature on rooftop farms, shared courtyards, and the people maintaining them.",
  discovered_at: NOW,
} as const;

const searchResponse: EditorialSearchResponse = {
  schema_version: "editorial-search.v1",
  query: "urban gardens",
  results: [result],
};

const article: EditorialArticleSummary = {
  slug: "cities-growing-upward",
  title_en: "How Cities Are Growing Upward",
  title_zh: "城市如何向上生长",
  source_url: result.url,
  source_name: result.source,
  status: "ready",
  generated_at: NOW,
  updated_at: NOW,
};

function generation(
  state: EditorialGenerationJob["state"],
): EditorialGenerationJob {
  const terminal = state === "succeeded" || state === "failed";
  return {
    schema_version: "editorial-generation.v1",
    id: "generation-urban-gardens",
    state,
    source_url: result.url,
    source_title: result.title,
    baseline_band: 5.5,
    learning_focus: null,
    article_slug: state === "succeeded" ? article.slug : null,
    error:
      state === "failed"
        ? {
            code: "source_unavailable",
            message: "这篇文章暂时无法读取。",
            retryable: true,
          }
        : null,
    created_at: NOW,
    updated_at: NOW,
    completed_at: terminal ? NOW : null,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

function createStorage(
  initial: Record<string, string> = {},
): EditorialJobStorage {
  const values = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    removeItem: vi.fn((key: string) => values.delete(key)),
  };
}

function createClient(
  overrides: Partial<EditorialClient> = {},
): EditorialClient {
  return {
    listArticles: vi.fn(async () => ({
      schema_version: "editorial-article-list.v1" as const,
      articles: [],
    })),
    search: vi.fn(async () => searchResponse),
    createGeneration: vi.fn(async () => ({ job: generation("running") })),
    getGeneration: vi.fn(async () => ({ job: generation("succeeded") })),
    getArticle: vi.fn(async () => {
      throw new Error("not used");
    }),
    deleteArticle: vi.fn(async () => undefined),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("editorial client adapter", () => {
  it("uses only the fixed same-origin editorial endpoints and validates responses", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/v1/editorial/search") {
        return new Response(JSON.stringify(searchResponse), { status: 200 });
      }
      if (path === "/api/v1/editorial/generations" && init?.method === "POST") {
        return new Response(JSON.stringify({ job: generation("running") }), {
          status: 202,
        });
      }
      if (
        path === "/api/v1/editorial/generations/generation-urban-gardens"
      ) {
        return new Response(JSON.stringify({ job: generation("succeeded") }), {
          status: 200,
        });
      }
      if (path === "/api/v1/editorial/articles") {
        return new Response(
          JSON.stringify({
            schema_version: "editorial-article-list.v1",
            articles: [article],
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await editorialApi.search({ query: "urban gardens", page_size: 10 });
    await editorialApi.createGeneration({
      result_id: result.id,
      baseline_band: 5.5,
      learning_focus: null,
    });
    await editorialApi.getGeneration("generation-urban-gardens");
    await editorialApi.listArticles();

    expect(fetchMock.mock.calls.map(([path]) => String(path))).toEqual([
      "/api/v1/editorial/search",
      "/api/v1/editorial/generations",
      "/api/v1/editorial/generations/generation-urban-gardens",
      "/api/v1/editorial/articles",
    ]);
    expect(fetchMock.mock.calls.every(([, init]) => init?.credentials === "same-origin")).toBe(
      true,
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      query: "urban gardens",
      page_size: 10,
    });
  });

  it("rejects malformed response data with a stable learner-facing error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
      ),
    );

    await expect(editorialApi.listArticles()).rejects.toMatchObject({
      name: "ApiError",
      code: "invalid_response",
      message: "云端返回了无法识别的外刊数据，请稍后重试。",
    });
  });
});

describe("editorial library", () => {
  it("opens search-first, then shows recent issues with direct reader links", async () => {
    const pending = deferred<{
      schema_version: "editorial-article-list.v1";
      articles: EditorialArticleSummary[];
    }>();
    const client = createClient({ listArticles: vi.fn(() => pending.promise) });
    const { container } = render(
      <EditorialLibraryPage client={client} storage={createStorage()} />,
    );

    const search = screen.getByRole("search", { name: "搜索英文文章" });
    expect(screen.getByRole("searchbox", { name: "搜索英文文章" })).toBeVisible();
    expect(screen.getByText("正在读取我的外刊")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    pending.resolve({
      schema_version: "editorial-article-list.v1",
      articles: [article],
    });

    const recent = await screen.findByRole("region", { name: "我的外刊" });
    const issueLink = within(recent).getByRole("link", {
      name: /How Cities Are Growing Upward/,
    });
    expect(issueLink).toHaveAttribute(
      "href",
      "/library/editorial/cities-growing-upward",
    );
    const issueImage = recent.querySelector(".editorial-story-card img");
    expect(issueImage).toBeInTheDocument();
    expect(issueImage).toHaveAttribute("src", expect.stringMatching(/\.webp$/u));
    expect(issueImage?.getAttribute("alt")?.trim()).not.toBe("");
    expect(
      search.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.querySelector("[class*='poster']")).toBeNull();
  });

  it("searches on submit and requires selection before generation", async () => {
    const user = userEvent.setup();
    const client = createClient();
    render(
      <EditorialLibraryPage
        client={client}
        storage={createStorage()}
        baselineBand={5.5}
        pollIntervalMs={60_000}
      />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "搜索英文文章" }),
      "urban gardens",
    );
    expect(client.search).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "搜索" }));

    expect(client.search).toHaveBeenCalledWith(
      { query: "urban gardens", page_size: 10 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const row = await screen.findByRole("listitem", {
      name: "How Cities Are Growing Upward",
    });
    expect(within(row).getByText("Example Review")).toBeVisible();
    const originalLink = within(row).getByRole("link", { name: "阅读原文" });
    expect(originalLink).toHaveAttribute("href", result.url);
    expect(originalLink).toHaveAttribute("target", "_blank");
    expect(originalLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("button", { name: "生成外刊" })).toBeNull();
    expect(client.createGeneration).not.toHaveBeenCalled();

    await user.click(
      within(row).getByRole("radio", { name: "选择 How Cities Are Growing Upward" }),
    );
    expect(client.createGeneration).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "生成外刊" }));

    expect(client.createGeneration).toHaveBeenCalledWith(
      {
        result_id: result.id,
        baseline_band: 5.5,
        learning_focus: null,
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect((await screen.findAllByText("正在生成")).length).toBeGreaterThan(0);
  });

  it("polls a running job, refreshes the library, and exposes the finished issue", async () => {
    const user = userEvent.setup();
    const listArticles = vi
      .fn()
      .mockResolvedValueOnce({
        schema_version: "editorial-article-list.v1",
        articles: [],
      })
      .mockResolvedValue({
        schema_version: "editorial-article-list.v1",
        articles: [article],
      });
    const client = createClient({ listArticles });
    render(
      <EditorialLibraryPage
        client={client}
        storage={createStorage()}
        baselineBand={5.5}
        pollIntervalMs={5}
      />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "搜索英文文章" }),
      "urban gardens",
    );
    await user.click(screen.getByRole("button", { name: "搜索" }));
    await user.click(
      await screen.findByRole("radio", {
        name: "选择 How Cities Are Growing Upward",
      }),
    );
    await user.click(screen.getByRole("button", { name: "生成外刊" }));

    await waitFor(() => expect(client.getGeneration).toHaveBeenCalled());
    const open = await screen.findByRole("link", { name: "打开外刊" });
    expect(open).toHaveAttribute(
      "href",
      "/library/editorial/cities-growing-upward",
    );
    expect(listArticles).toHaveBeenCalledTimes(2);
  });

  it("shows search loading and opens an existing issue without another generation", async () => {
    const user = userEvent.setup();
    const pending = deferred<EditorialSearchResponse>();
    const client = createClient({
      listArticles: vi.fn(async () => ({
        schema_version: "editorial-article-list.v1" as const,
        articles: [article],
      })),
      search: vi.fn(() => pending.promise),
    });
    render(
      <EditorialLibraryPage client={client} storage={createStorage()} />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "搜索英文文章" }),
      "urban gardens",
    );
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(screen.getByRole("button", { name: "正在搜索" })).toBeDisabled();
    pending.resolve(searchResponse);

    const row = await screen.findByRole("listitem", {
      name: "How Cities Are Growing Upward",
    });
    expect(within(row).getByRole("link", { name: "打开外刊" })).toHaveAttribute(
      "href",
      "/library/editorial/cities-growing-upward",
    );
    expect(within(row).queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "生成外刊" })).toBeNull();
    expect(client.createGeneration).not.toHaveBeenCalled();
  });

  it("recovers a persisted active job from server state after returning", async () => {
    const storage = createStorage({
      [EDITORIAL_ACTIVE_JOB_STORAGE_KEY]: JSON.stringify([
        "generation-urban-gardens",
      ]),
    });
    const client = createClient({
      getGeneration: vi.fn(async () => ({ job: generation("running") })),
    });
    render(
      <EditorialLibraryPage
        client={client}
        storage={storage}
        pollIntervalMs={60_000}
      />,
    );

    expect(await screen.findByText("正在生成")).toBeVisible();
    expect(client.getGeneration).toHaveBeenCalledWith(
      "generation-urban-gardens",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("persists a generation response that finishes after the page route unmounts", async () => {
    const user = userEvent.setup();
    const storage = createStorage();
    const pending = deferred<{ job: EditorialGenerationJob }>();
    const getGeneration = vi.fn(async () => ({ job: generation("running") }));
    const client = createClient({
      createGeneration: vi.fn(() => pending.promise),
      getGeneration,
    });
    const first = render(
      <EditorialLibraryPage
        client={client}
        storage={storage}
        baselineBand={5.5}
        pollIntervalMs={60_000}
      />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "搜索英文文章" }),
      "urban gardens",
    );
    await user.click(screen.getByRole("button", { name: "搜索" }));
    await user.click(
      await screen.findByRole("radio", {
        name: "选择 How Cities Are Growing Upward",
      }),
    );
    await user.click(screen.getByRole("button", { name: "生成外刊" }));
    first.unmount();
    pending.resolve({ job: generation("running") });

    await waitFor(() =>
      expect(storage.setItem).toHaveBeenCalledWith(
        EDITORIAL_ACTIVE_JOB_STORAGE_KEY,
        JSON.stringify(["generation-urban-gardens"]),
      ),
    );

    render(
      <EditorialLibraryPage
        client={client}
        storage={storage}
        pollIntervalMs={60_000}
      />,
    );
    expect(await screen.findAllByText("正在生成")).not.toHaveLength(0);
    expect(getGeneration).toHaveBeenCalledWith(
      "generation-urban-gardens",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("keeps a durable job id when generation startup returns an error", async () => {
    const user = userEvent.setup();
    const storage = createStorage();
    const client = createClient({
      createGeneration: vi.fn(async () => {
        throw new ApiError(502, "generation_start_pending", "internal detail", {
          job_id: "generation-urban-gardens",
        });
      }),
      getGeneration: vi.fn(async () => ({ job: generation("running") })),
    });
    render(
      <EditorialLibraryPage
        client={client}
        storage={storage}
        baselineBand={5.5}
        pollIntervalMs={60_000}
      />,
    );

    await user.type(
      screen.getByRole("searchbox", { name: "搜索英文文章" }),
      "urban gardens",
    );
    await user.click(screen.getByRole("button", { name: "搜索" }));
    await user.click(
      await screen.findByRole("radio", {
        name: "选择 How Cities Are Growing Upward",
      }),
    );
    await user.click(screen.getByRole("button", { name: "生成外刊" }));

    expect(await screen.findAllByText("正在生成")).not.toHaveLength(0);
    expect(storage.setItem).toHaveBeenCalledWith(
      EDITORIAL_ACTIVE_JOB_STORAGE_KEY,
      JSON.stringify(["generation-urban-gardens"]),
    );
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("keeps empty and safe error states inside the search flow", async () => {
    const user = userEvent.setup();
    const client = createClient({
      search: vi
        .fn()
        .mockResolvedValueOnce({
          schema_version: "editorial-search.v1",
          query: "unlikely subject",
          results: [],
        })
        .mockRejectedValueOnce(new Error("untrusted upstream details")),
    });
    render(
      <EditorialLibraryPage client={client} storage={createStorage()} />,
    );
    const searchbox = screen.getByRole("searchbox", {
      name: "搜索英文文章",
    });

    await user.type(searchbox, "unlikely subject");
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByText("没有找到可用文章")).toBeVisible();

    await user.clear(searchbox);
    await user.type(searchbox, "another subject");
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "搜索暂时不可用，请稍后重试。",
    );
    expect(screen.queryByText("untrusted upstream details")).toBeNull();
    expect(screen.getByRole("button", { name: "返回我的外刊" })).toBeVisible();
  });

  it("keeps mobile DOM order as search, active work, then content", async () => {
    const client = createClient({
      getGeneration: vi.fn(async () => ({ job: generation("running") })),
      listArticles: vi.fn(async () => ({
        schema_version: "editorial-article-list.v1" as const,
        articles: [article],
      })),
    });
    const storage = createStorage({
      [EDITORIAL_ACTIVE_JOB_STORAGE_KEY]: JSON.stringify([
        "generation-urban-gardens",
      ]),
    });
    const { container } = render(
      <EditorialLibraryPage
        client={client}
        storage={storage}
        pollIntervalMs={60_000}
      />,
    );

    await screen.findByText("正在生成");
    await screen.findByRole("region", { name: "我的外刊" });
    const ordered = Array.from(
      container.querySelectorAll<HTMLElement>("[data-editorial-order]"),
    ).map((node) => node.dataset.editorialOrder);
    expect(ordered).toEqual(["search", "jobs", "content"]);
  });
});
