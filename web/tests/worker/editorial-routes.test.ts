import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  EditorialArticleListResponseSchema,
  EditorialArticleResponseSchema,
  EditorialGenerationResponseSchema,
  EditorialImportResponseSchema,
  EditorialReaderDocument,
  EditorialSearchResponse,
} from "../../src/shared/editorial";
import type { ErrorResponse } from "../../src/shared/contracts";
import { resetGoogleAccessTokenCacheForTests } from "../../src/worker/google/oauth";
import app from "../../src/worker/index";
import type { Env } from "../../src/worker/env";

interface EditorialRoutesTestEnv {
  DB: D1Database;
}

type EditorialGenerationResponse = typeof EditorialGenerationResponseSchema._output;
type EditorialArticleListResponse = typeof EditorialArticleListResponseSchema._output;
type EditorialArticleResponse = typeof EditorialArticleResponseSchema._output;
type EditorialImportResponse = typeof EditorialImportResponseSchema._output;

const testEnv = env as unknown as EditorialRoutesTestEnv;
const ORIGIN = "http://localhost:5173";
const ACCESS_PHRASE = "test-access-phrase";
const SOURCE_URL = "https://example.org/features/city-shade";
const AUTH_VERIFIER =
  "23cf64ab1a1f9893c933f5a0b081be728bbc864bade5f4f0ef5ee31bd010a1fc";

let encodedCredential = "";

function pemFromPkcs8(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const body = btoa(binary).match(/.{1,64}/gu)?.join("\n") ?? "";
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
}

async function serviceAccount(): Promise<string> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  return btoa(
    JSON.stringify({
      client_email: "editorial@test-project.iam.gserviceaccount.com",
      private_key: pemFromPkcs8(
        await crypto.subtle.exportKey("pkcs8", pair.privateKey),
      ),
      token_uri: "https://oauth2.googleapis.com/token",
    }),
  );
}

function routeEnv(): Env {
  return {
    APP_VERSION: "test",
    AUTH_ACCESS_VERIFIER: AUTH_VERIFIER,
    DB: testEnv.DB,
    ENVIRONMENT: "local",
    GEMINI_API_KEY: "test-gemini-key",
    GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
    GOOGLE_CLOUD_PROJECT: "test-project",
    AGENT_SEARCH_LOCATION: "global",
    AGENT_SEARCH_DATA_STORE_ID: "editorial-public-sites",
    GCS_BUCKET_NAME: "test-editorial-private",
  } as Env;
}

function request(
  path: string,
  init: RequestInit & { cookie?: string; origin?: string | null } = {},
): Promise<Response> {
  const { cookie, origin = ORIGIN, headers: initHeaders, ...requestInit } = init;
  const headers = new Headers(initHeaders);
  if (cookie !== undefined) headers.set("Cookie", cookie);
  if (origin !== null) headers.set("Origin", origin);
  return app.request(
    new Request(`${ORIGIN}/api/v1/editorial${path}`, {
      ...requestInit,
      headers,
    }),
    undefined,
    routeEnv(),
  );
}

async function login(): Promise<string> {
  const response = await app.request(
    new Request(`${ORIGIN}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        "CF-Connecting-IP": "203.0.113.210",
      },
      body: JSON.stringify({ access_phrase: ACCESS_PHRASE }),
    }),
    undefined,
    routeEnv(),
  );
  expect(response.status).toBe(204);
  return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
}

function generatedDocument(): EditorialReaderDocument {
  return {
    schema_version: "editorial-reader.v1",
    article_slug: "cities-rediscover-shade",
    source: {
      title: "Cities rediscover shade",
      url: SOURCE_URL,
      canonical_url: SOURCE_URL,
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
    generated_at: "2026-07-29T08:05:00.000Z",
  };
}

function providerFetch() {
  let storedDocument = "";
  const fetchMock = vi.fn().mockImplementation(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({
            access_token: "test-cloud-access-token",
            token_type: "Bearer",
            expires_in: 3_600,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("discoveryengine.googleapis.com")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: "provider-result-1",
                document: {
                  derivedStructData: {
                    title: "Cities rediscover shade",
                    link: SOURCE_URL,
                    displayLink: "Example Journal",
                    snippets: [
                      { snippet: "How shade is returning to city planning." },
                    ],
                  },
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (
        url ===
          "https://generativelanguage.googleapis.com/v1beta/interactions" &&
        init?.method === "POST"
      ) {
        return new Response(
          JSON.stringify({ id: "interaction-editorial-1", status: "in_progress" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (
        url.endsWith("/interactions/interaction-editorial-1") &&
        init?.method === "GET"
      ) {
        return new Response(
          JSON.stringify({
            id: "interaction-editorial-1",
            status: "completed",
            steps: [
              {
                type: "model_output",
                content: [
                  { type: "text", text: JSON.stringify(generatedDocument()) },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (
        url.endsWith("/interactions/interaction-editorial-1") &&
        init?.method === "DELETE"
      ) {
        return new Response(null, { status: 204 });
      }
      if (url.includes("storage.googleapis.com/upload/") && init?.method === "POST") {
        const raw = init.body;
        storedDocument =
          typeof raw === "string"
            ? raw
            : new TextDecoder().decode(raw as Uint8Array);
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("storage.googleapis.com/storage/") && init?.method === "GET") {
        return new Response(storedDocument, {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(new TextEncoder().encode(storedDocument).byteLength),
            ETag: '"test-editorial-etag"',
          },
        });
      }
      if (url.includes("storage.googleapis.com/storage/") && init?.method === "DELETE") {
        storedDocument = "";
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected provider URL: ${url}`);
    },
  );
  return fetchMock;
}

beforeAll(async () => {
  encodedCredential = await serviceAccount();
});

beforeEach(async () => {
  resetGoogleAccessTokenCacheForTests();
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM editorial_assets"),
    testEnv.DB.prepare("DELETE FROM editorial_documents"),
    testEnv.DB.prepare("DELETE FROM editorial_generations"),
    testEnv.DB.prepare("DELETE FROM editorial_articles"),
    testEnv.DB.prepare("DELETE FROM editorial_search_results"),
    testEnv.DB.prepare("DELETE FROM authenticated_rate_limits"),
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetGoogleAccessTokenCacheForTests();
});

describe("authenticated editorial routes", () => {
  it.each([
    ["POST", "/search", { query: "urban climate", page_size: 5 }],
    ["POST", "/generations", { result_id: "search-missing", baseline_band: 6.5 }],
    ["POST", "/imports", { document: {}, assets: [] }],
    ["GET", "/generations/generation-missing", undefined],
    ["GET", "/articles", undefined],
    ["GET", "/articles/missing", undefined],
    ["GET", "/articles/missing/assets/missing", undefined],
    ["DELETE", "/articles/missing", undefined],
  ])("requires a session for %s %s", async (method, path, body) => {
    const response = await request(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    expect(response.status).toBe(401);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "authentication_required",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects cross-origin writes and arbitrary source URLs", async () => {
    const cookie = await login();
    const crossOrigin = await request("/search", {
      method: "POST",
      cookie,
      origin: "https://example.test",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "urban climate", page_size: 5 }),
    });
    expect(crossOrigin.status).toBe(403);

    const arbitraryUrl = await request("/generations", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        result_id: "search-missing",
        baseline_band: 6.5,
        source_url: "https://attacker.example/private-target",
      }),
    });
    expect(arbitraryUrl.status).toBe(400);
    expect((await arbitraryUrl.json<ErrorResponse>()).error.code).toBe(
      "invalid_editorial_generation_request",
    );
  });

  it("enforces a session-scoped editorial search rate limit", async () => {
    const cookie = await login();
    const row = await testEnv.DB.prepare(
      "SELECT token_hash FROM sessions LIMIT 1",
    ).first<{ token_hash: string }>();
    await testEnv.DB.prepare(
      `INSERT INTO authenticated_rate_limits (
         subject_hash, scope, window_started_at, request_count
       ) VALUES (?, 'editorial_search', ?, 12)`,
    )
      .bind(row?.token_hash, new Date().toISOString())
      .run();

    const response = await request("/search", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "urban climate", page_size: 5 }),
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toMatch(/^\d+$/u);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "editorial_search_rate_limited",
    );
  });
});

describe("search-first editorial lifecycle", () => {
  it("falls back to stateless Gemini grounded search when Agent Search is not configured", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "interaction-search-fallback",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    results: [
                      {
                        title: "A quiet city experiment",
                        url: "https://example.com/features/quiet-city",
                        snippet: "A long-form report about urban noise.",
                      },
                    ],
                  }),
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();
    const fallbackEnv = {
      ...routeEnv(),
      GOOGLE_CLOUD_PROJECT: undefined,
      AGENT_SEARCH_LOCATION: undefined,
      AGENT_SEARCH_DATA_STORE_ID: undefined,
    };
    const response = await app.request(
      new Request(`${ORIGIN}/api/v1/editorial/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: ORIGIN,
        },
        body: JSON.stringify({ query: "urban sound", page_size: 20 }),
      }),
      undefined,
      fallbackEnv,
    );
    const body = await response.json<EditorialSearchResponse>();
    expect(response.status).toBe(200);
    expect(body.results).toMatchObject([
      {
        title: "A quiet city experiment",
        url: "https://example.com/features/quiet-city",
      },
    ]);
    const requestBody = JSON.parse(
      String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body),
    ) as Record<string, unknown>;
    expect(requestBody).toMatchObject({ store: false });
  });

  it("searches, generates, resumes, reads, lists, and safely deletes one issue", async () => {
    const fetchMock = providerFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();

    const searched = await request("/search", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "  urban   shade  ", page_size: 5 }),
    });
    const searchBody = await searched.json<EditorialSearchResponse>();
    expect(searched.status).toBe(200);
    expect(searchBody.query).toBe("urban shade");
    expect(searchBody.results).toHaveLength(1);
    const resultId = searchBody.results[0]!.id;

    const started = await request("/generations", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        result_id: resultId,
        baseline_band: 6.5,
        learning_focus: "argument structure",
      }),
    });
    const startBody = await started.json<EditorialGenerationResponse>();
    expect(started.status).toBe(202);
    expect(startBody.job).toMatchObject({ state: "running", source_url: SOURCE_URL });

    const completed = await request(`/generations/${startBody.job.id}`, {
      cookie,
      origin: null,
    });
    const completedBody = await completed.json<EditorialGenerationResponse>();
    expect(completed.status).toBe(200);
    expect(completedBody.job).toMatchObject({
      state: "succeeded",
      article_slug: "cities-rediscover-shade",
    });
    const storedJob = await testEnv.DB.prepare(
      `SELECT provider_interaction_id FROM editorial_generations
       WHERE owner_id = 'primary' AND id = ?`,
    )
      .bind(startBody.job.id)
      .first<{ provider_interaction_id: string | null }>();
    expect(storedJob?.provider_interaction_id).toBeNull();

    const listed = await request("/articles", { cookie, origin: null });
    const listBody = await listed.json<EditorialArticleListResponse>();
    expect(listed.status).toBe(200);
    expect(listBody.articles).toMatchObject([
      { slug: "cities-rediscover-shade", status: "ready" },
    ]);

    const read = await request("/articles/cities-rediscover-shade", {
      cookie,
      origin: null,
    });
    const readBody = await read.json<EditorialArticleResponse>();
    expect(read.status).toBe(200);
    expect(readBody.document).toMatchObject({
      article_slug: "cities-rediscover-shade",
      source: { url: SOURCE_URL },
    });
    expect(read.headers.get("cache-control")).toBe("no-store");

    const removed = await request("/articles/cities-rediscover-shade", {
      method: "DELETE",
      cookie,
    });
    expect(removed.status).toBe(204);
    const missing = await request("/articles/cities-rediscover-shade", {
      cookie,
      origin: null,
    });
    expect(missing.status).toBe(404);
    expect((await missing.json<ErrorResponse>()).error.code).toBe(
      "editorial_article_not_found",
    );
    const deletedJob = await request(`/generations/${startBody.job.id}`, {
      cookie,
      origin: null,
    });
    expect(deletedJob.status).toBe(404);
    expect((await deletedJob.json<ErrorResponse>()).error.code).toBe(
      "editorial_generation_not_found",
    );

    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: (init as RequestInit | undefined)?.method ?? "GET",
    }));
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ method: "DELETE", url: expect.stringContaining("interactions/interaction-editorial-1") }),
        expect.objectContaining({ method: "POST", url: expect.stringContaining("storage.googleapis.com/upload/") }),
        expect.objectContaining({ method: "DELETE", url: expect.stringContaining("storage.googleapis.com/storage/") }),
      ]),
    );
  });

  it("returns safe provider failures and persists the failed job for recovery", async () => {
    const fetchMock = providerFetch();
    fetchMock.mockImplementationOnce(async (input: string | URL | Request) => {
      if (String(input) === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({
            access_token: "test-cloud-access-token",
            token_type: "Bearer",
            expires_in: 3_600,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error("unexpected first request");
    });
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();

    const searched = await request("/search", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "urban shade", page_size: 5 }),
    });
    expect(searched.status).toBe(200);
    const resultId = (await searched.json<EditorialSearchResponse>()).results[0]!.id;

    fetchMock.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          error: { code: "content_blocked", message: "private provider trace" },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );
    const response = await request("/generations", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result_id: resultId, baseline_band: 6.5 }),
    });
    const raw = await response.text();
    const body = JSON.parse(raw) as ErrorResponse;
    expect(response.status).toBe(502);
    expect(body.error.code).toBe("editorial_generation_refused");
    expect(raw).not.toContain("private provider trace");
    expect(body.error.fields?.job_id).toMatch(/^[A-Za-z0-9_-]+$/u);

    const stored = await testEnv.DB.prepare(
      `SELECT status, error_code, error_message FROM editorial_generations
       WHERE owner_id = 'primary' AND id = ?`,
    )
      .bind(body.error.fields?.job_id)
      .first<{ status: string; error_code: string; error_message: string }>();
    expect(stored).toEqual({
      status: "failed",
      error_code: "gemini_refused",
      error_message: "Gemini declined to process this content.",
    });
  });

  it("keeps a job queued when provider startup fails transiently", async () => {
    const fetchMock = providerFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();
    const searched = await request("/search", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "urban shade", page_size: 5 }),
    });
    const resultId = (await searched.json<EditorialSearchResponse>()).results[0]!.id;

    fetchMock.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          error: { code: "service_unavailable", message: "private trace" },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      ),
    );
    const response = await request("/generations", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result_id: resultId, baseline_band: 6.5 }),
    });
    const raw = await response.text();
    const body = JSON.parse(raw) as ErrorResponse;
    expect(response.status).toBe(502);
    expect(body.error.code).toBe("editorial_generation_provider_error");
    expect(raw).not.toContain("private trace");

    const stored = await testEnv.DB.prepare(
      `SELECT status, provider_interaction_id, completed_at
       FROM editorial_generations WHERE owner_id = 'primary' AND id = ?`,
    )
      .bind(body.error.fields?.job_id)
      .first<{
        status: string;
        provider_interaction_id: string | null;
        completed_at: string | null;
      }>();
    expect(stored).toEqual({
      status: "queued",
      provider_interaction_id: null,
      completed_at: null,
    });
  });
});

describe("authenticated legacy editorial import", () => {
  function importBody(objectKey = "editorial/primary/cities-rediscover-shade/source.pdf") {
    return {
      document: generatedDocument(),
      assets: [
        {
          id: "legacy-source-pdf",
          article_slug: "cities-rediscover-shade",
          kind: "pdf",
          object_key: objectKey,
          content_type: "application/pdf",
          byte_size: 4_096,
          sha256: "f".repeat(64),
          created_at: "2026-07-29T08:00:00.000Z",
        },
      ],
    };
  }

  it("writes normalized reader JSON and idempotently upserts uploaded asset metadata", async () => {
    const fetchMock = providerFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();

    const first = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(importBody()),
    });
    const firstBody = await first.json<EditorialImportResponse>();
    expect(first.status).toBe(200);
    expect(firstBody).toMatchObject({
      schema_version: "editorial-import.v1",
      article: { slug: "cities-rediscover-shade", status: "ready" },
      assets: [
        {
          id: "legacy-source-pdf",
          object_key: "editorial/primary/cities-rediscover-shade/source.pdf",
        },
      ],
    });
    expect(firstBody.document_sha256).toMatch(/^[a-f0-9]{64}$/u);

    const retry = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(importBody()),
    });
    expect(retry.status).toBe(200);
    const counts = await testEnv.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM editorial_articles WHERE owner_id = 'primary') AS articles,
         (SELECT COUNT(*) FROM editorial_documents WHERE owner_id = 'primary') AS documents,
         (SELECT COUNT(*) FROM editorial_assets WHERE owner_id = 'primary') AS assets`,
    ).first<{ articles: number; documents: number; assets: number }>();
    expect(counts).toEqual({ articles: 1, documents: 1, assets: 1 });

    const reader = await request("/articles/cities-rediscover-shade", {
      cookie,
      origin: null,
    });
    expect(reader.status).toBe(200);
    expect((await reader.json<EditorialArticleResponse>()).document).toMatchObject({
      article_slug: "cities-rediscover-shade",
      source: { url: SOURCE_URL },
    });
    const providerUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(providerUrls.some((url) => url.includes("source.pdf"))).toBe(false);
  });

  it("serves an owned private asset through an authenticated integrity-checked route", async () => {
    const fetchMock = providerFetch();
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();
    const pdf = new TextEncoder().encode("private-pdf-fixture");
    const imported = importBody();
    imported.assets[0]!.byte_size = pdf.byteLength;
    imported.assets[0]!.sha256 = await crypto.subtle
      .digest("SHA-256", pdf)
      .then((digest) =>
        [...new Uint8Array(digest)]
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join(""),
      );
    const response = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(imported),
    });
    expect(response.status).toBe(200);

    const assetFetch = vi.fn().mockResolvedValue(
      new Response(pdf, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(pdf.byteLength),
          ETag: '"asset-etag"',
        },
      }),
    );
    vi.stubGlobal("fetch", assetFetch);
    const asset = await request(
      "/articles/cities-rediscover-shade/assets/legacy-source-pdf",
      { cookie, origin: null },
    );
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toBe("application/pdf");
    expect(asset.headers.get("content-disposition")).toBe(
      'inline; filename="source.pdf"',
    );
    expect(asset.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await asset.arrayBuffer())).toEqual(pdf);
    expect(assetFetch).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-owner asset paths before touching private storage", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const cookie = await login();
    const response = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        importBody(
          "editorial/secondary/cities-rediscover-shade/source.pdf",
        ),
      ),
    });
    expect(response.status).toBe(400);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "invalid_editorial_import_assets",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    const count = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM editorial_articles",
    ).first<{ count: number }>();
    expect(count?.count).toBe(0);
  });

  it("bounds import bodies and enforces its authenticated rate limit", async () => {
    const cookie = await login();
    const oversized = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ padding: "x".repeat(513 * 1024) }),
    });
    expect(oversized.status).toBe(413);

    const row = await testEnv.DB.prepare(
      "SELECT token_hash FROM sessions LIMIT 1",
    ).first<{ token_hash: string }>();
    await testEnv.DB.prepare(
      `INSERT OR REPLACE INTO authenticated_rate_limits (
         subject_hash, scope, window_started_at, request_count
       ) VALUES (?, 'editorial_import', ?, 10)`,
    )
      .bind(row?.token_hash, new Date().toISOString())
      .run();
    const limited = await request("/imports", {
      method: "POST",
      cookie,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(importBody()),
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/u);
    expect((await limited.json<ErrorResponse>()).error.code).toBe(
      "editorial_import_rate_limited",
    );
  });
});
