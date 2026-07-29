import { afterEach, describe, expect, it, vi } from "vitest";

import {
  GEMINI_SOURCE_SEARCH_MODEL,
  searchEditorialSourcesWithGemini,
} from "../../src/worker/editorial/gemini-source-search";

afterEach(() => vi.unstubAllGlobals());

function interaction(output: unknown): Response {
  return new Response(
    JSON.stringify({
      id: "interaction-search-1",
      status: "completed",
      steps: [
        {
          type: "model_output",
          content: [{ type: "text", text: JSON.stringify(output) }],
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("Gemini grounded article search", () => {
  it("uses stateless Google Search and returns public canonical rows", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      interaction({
        results: [
          {
            title: "A quiet city experiment",
            url: "https://example.com/features/quiet-city#chapter",
            snippet: "A long-form report about urban noise.",
          },
          {
            title: "Duplicate",
            url: "https://example.com/features/quiet-city",
            snippet: "Duplicate canonical URL.",
          },
          {
            title: "Private",
            url: "https://127.0.0.1/private",
            snippet: "Must be removed.",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await searchEditorialSourcesWithGemini(
      "  urban   sound  ",
      { pageSize: 5, now: () => "2026-07-29T08:00:00.000Z" },
      { GEMINI_API_KEY: "test-gemini-key" },
    );

    expect(result.query).toBe("urban sound");
    expect(result.results).toEqual([
      expect.objectContaining({
        title: "A quiet city experiment",
        url: "https://example.com/features/quiet-city",
        source: "example.com",
        discovered_at: "2026-07-29T08:00:00.000Z",
      }),
    ]);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const request = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(request).toMatchObject({
      model: GEMINI_SOURCE_SEARCH_MODEL,
      store: false,
      tools: [{ type: "google_search", search_types: ["web_search"] }],
    });
    expect(request).toHaveProperty("response_format.schema");
    expect(new Headers(init.headers).get("Api-Revision")).toBeTruthy();
    expect(JSON.stringify(result)).not.toContain("test-gemini-key");
  });

  it("rejects unbounded requests and missing configuration", async () => {
    await expect(
      searchEditorialSourcesWithGemini("x", {}, { GEMINI_API_KEY: "key" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      searchEditorialSourcesWithGemini("valid query", { pageSize: 11 }, {}),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      searchEditorialSourcesWithGemini("valid query", {}, {}),
    ).rejects.toMatchObject({ status: 503 });
  });
});
