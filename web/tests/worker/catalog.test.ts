import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";

const forbiddenKeys = new Set([
  "exact_key",
  "accepted",
  "answer_refs",
  "relative_path",
  "filesystem_path",
  "local_path",
  "transcript",
  "learner_notes",
]);

function collectForbiddenKeys(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectForbiddenKeys);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, entry]) => [
    ...(forbiddenKeys.has(key) ? [key] : []),
    ...collectForbiddenKeys(entry),
  ]);
}

describe("GET /api/v1/catalog", () => {
  it("returns the complete public-safe catalog with cache validators", async () => {
    const response = await SELF.fetch("https://example.test/api/v1/catalog");
    const body = await response.json<CatalogResponse>();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=86400",
    );
    expect(response.headers.get("etag")).toMatch(/^"[a-f0-9]{64}"$/);
    expect(body.schema_version).toBe("catalog.v1");
    expect(body.items).toHaveLength(33);
    expect(collectForbiddenKeys(body)).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(
      /data[\\/]generated|private-materials/i,
    );
  });

  it.each([
    ["skill=reading", 14],
    ["skill=listening", 9],
    ["source=synthetic", 4],
    ["source=official_sample", 29],
    ["skill=writing&source=official_sample", 5],
  ])("filters by %s", async (query, expectedCount) => {
    const response = await SELF.fetch(
      `https://example.test/api/v1/catalog?${query}`,
    );
    const body = await response.json<CatalogResponse>();

    expect(response.status).toBe(200);
    expect(body.items).toHaveLength(expectedCount);
  });

  it.each([
    "skill=grammar",
    "source=private",
    "skill=reading&skill=writing",
    "unknown=value",
  ])("rejects invalid query %s", async (query) => {
    const response = await SELF.fetch(
      `https://example.test/api/v1/catalog?${query}`,
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: {
        code: "invalid_query",
        message: "Catalog filters are invalid.",
      },
    });
  });

  it("returns 304 for a matching ETag", async () => {
    const first = await SELF.fetch(
      "https://example.test/api/v1/catalog?skill=speaking",
    );
    const etag = first.headers.get("etag");
    expect(etag).toBeTruthy();

    const second = await SELF.fetch(
      "https://example.test/api/v1/catalog?skill=speaking",
      { headers: { "If-None-Match": etag ?? "" } },
    );

    expect(second.status).toBe(304);
    expect(second.headers.get("etag")).toBe(etag);
    expect(second.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=86400",
    );
    expect(await second.text()).toBe("");
  });
});
