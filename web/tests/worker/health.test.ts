import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import app from "../../src/worker";
import type { Env } from "../../src/worker/env";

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

describe("client-side routes", () => {
  it("serve the SPA shell through the Sites asset binding", async () => {
    const requestedPaths: string[] = [];
    const response = await app.request(
      "https://example.test/library",
      undefined,
      {
        APP_VERSION: "test",
        ASSETS: {
          fetch: async (request: RequestInfo | URL) => {
            const requestUrl =
              request instanceof Request ? request.url : request.toString();
            requestedPaths.push(new URL(requestUrl).pathname);
            return new Response("<!doctype html><title>IELTS Workbench</title>", {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          },
        } as Fetcher,
      } as Env,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(requestedPaths).toEqual(["/index.html"]);
  });
});
