import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/health", () => {
  it("returns the stable public health contract", async () => {
    const response = await SELF.fetch("https://example.test/api/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      schema_version: "health.v1",
      status: "ok",
      app_version: "test",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("unknown API routes", () => {
  it("returns the stable API not-found contract", async () => {
    const response = await SELF.fetch("https://example.test/api/v1/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: "not_found",
        message: "API route not found.",
      },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
