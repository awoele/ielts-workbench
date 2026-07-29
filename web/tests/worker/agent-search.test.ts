import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_SEARCH_REQUEST_TIMEOUT_MS,
  AgentSearchError,
  searchEditorialSources,
} from "../../src/worker/editorial/agent-search";
import {
  GOOGLE_OAUTH_TOKEN_ENDPOINT,
  resetGoogleAccessTokenCacheForTests,
} from "../../src/worker/google/oauth";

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
      client_email: "search@test-project.iam.gserviceaccount.com",
      private_key: pemFromPkcs8(
        await crypto.subtle.exportKey("pkcs8", pair.privateKey),
      ),
      token_uri: GOOGLE_OAUTH_TOKEN_ENDPOINT,
    }),
  );
}

const searchEnvBase = {
  GOOGLE_CLOUD_PROJECT: "test-project",
  AGENT_SEARCH_LOCATION: "global",
  AGENT_SEARCH_DATA_STORE_ID: "editorial-public-sites",
};

let encodedCredential: string;

function providerResult(
  id: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  return {
    id,
    document: {
      id,
      derivedStructData: data,
    },
  };
}

function searchResponse(results: unknown[]): Response {
  return new Response(JSON.stringify({ results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function fetchWithSearchResponse(response: Response) {
  return vi.fn().mockImplementation((input: string | URL | Request) => {
    const url = String(input);
    if (url === GOOGLE_OAUTH_TOKEN_ENDPOINT) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: "test-agent-search-token",
            token_type: "Bearer",
            expires_in: 3_600,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    }
    return Promise.resolve(response.clone());
  });
}

beforeEach(async () => {
  encodedCredential = await serviceAccount();
  resetGoogleAccessTokenCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetGoogleAccessTokenCacheForTests();
});

describe("Google Agent Search editorial adapter", () => {
  it("normalizes the query, clamps page size, and calls servingConfigs search", async () => {
    const fetchMock = fetchWithSearchResponse(searchResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    const response = await searchEditorialSources(
      "  visual   culture \n and society  ",
      { pageSize: 99, now: () => "2026-07-29T08:00:00.000Z" },
      {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      },
    );

    expect(response).toEqual({
      schema_version: "editorial-search.v1",
      query: "visual culture and society",
      results: [],
    });
    const searchCall = fetchMock.mock.calls.find(
      ([url]) => String(url) !== GOOGLE_OAUTH_TOKEN_ENDPOINT,
    ) as [string, RequestInit] | undefined;
    expect(searchCall).toBeDefined();
    const [url, init] = searchCall!;
    expect(url).toBe(
      "https://discoveryengine.googleapis.com/v1/projects/test-project/locations/global/collections/default_collection/dataStores/editorial-public-sites/servingConfigs/default_search:search",
    );
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-agent-search-token",
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(AGENT_SEARCH_REQUEST_TIMEOUT_MS).toBeGreaterThan(0);
    expect(JSON.parse(String(init.body))).toEqual({
      query: "visual culture and society",
      pageSize: 10,
      languageCode: "en",
    });

    await searchEditorialSources("culture", { pageSize: 0 }, {
      ...searchEnvBase,
      GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
    });
    const searchCalls = fetchMock.mock.calls.filter(
      ([calledUrl]) => String(calledUrl) !== GOOGLE_OAUTH_TOKEN_ENDPOINT,
    ) as Array<[string, RequestInit]>;
    expect(JSON.parse(String(searchCalls.at(-1)?.[1].body))).toMatchObject({
      pageSize: 1,
    });
  });

  it("retains only allowed HTTPS results and removes canonical duplicates", async () => {
    const results = [
      providerResult("one", {
        title: "The social life of photographs",
        link: "https://example.org/articles/photo-life#chapter-one",
        displayLink: "Example Review",
        snippets: [{ snippet: "A long-form essay about images and memory." }],
      }),
      providerResult("duplicate", {
        title: "Duplicate",
        link: "https://example.org/articles/photo-life#chapter-two",
        snippets: [{ snippet: "Duplicate URL with another fragment." }],
      }),
      providerResult("http", {
        title: "Insecure",
        link: "http://example.org/insecure",
        snippets: [{ snippet: "Must be removed." }],
      }),
      providerResult("private", {
        title: "Private host",
        link: "https://127.0.0.1/private",
        snippets: [{ snippet: "Must be removed." }],
      }),
      providerResult("empty", {
        title: "No snippet",
        link: "https://example.org/no-snippet",
      }),
    ];
    vi.stubGlobal(
      "fetch",
      fetchWithSearchResponse(searchResponse(results)),
    );

    const response = await searchEditorialSources(
      "photography",
      { now: () => "2026-07-29T08:00:00.000Z" },
      {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      },
    );

    expect(response.results).toHaveLength(1);
    expect(response.results[0]).toEqual({
      id: expect.stringMatching(/^search-[a-f0-9]{32}$/u),
      title: "The social life of photographs",
      url: "https://example.org/articles/photo-life",
      source: "Example Review",
      snippet: "A long-form essay about images and memory.",
      discovered_at: "2026-07-29T08:00:00.000Z",
    });
    expect(JSON.stringify(response)).not.toContain("derivedStructData");
  });

  it("maps Agent Search timeouts without leaking transport details", async () => {
    const timeout = new Error("private network address");
    timeout.name = "TimeoutError";
    const fetchMock = fetchWithSearchResponse(searchResponse([]));
    fetchMock.mockImplementation((input: string | URL | Request) =>
      String(input) === GOOGLE_OAUTH_TOKEN_ENDPOINT
        ? Promise.resolve(
            new Response(
              JSON.stringify({
                access_token: "test-token",
                token_type: "Bearer",
                expires_in: 3_600,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          )
        : Promise.reject(timeout),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      searchEditorialSources("culture", {}, {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      }),
    ).rejects.toMatchObject({
      kind: "timeout",
      status: 504,
      message: "Agent Search timed out.",
    });
  });

  it("maps quota failures to a stable safe error", async () => {
    vi.stubGlobal(
      "fetch",
      fetchWithSearchResponse(
        new Response(
          JSON.stringify({
            error: {
              code: 429,
              message: "private quota project and documentation URL",
              status: "RESOURCE_EXHAUSTED",
            },
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    try {
      await searchEditorialSources("culture", {}, {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      });
      throw new Error("Expected quota failure.");
    } catch (error) {
      expect(error).toBeInstanceOf(AgentSearchError);
      expect(error).toMatchObject({
        kind: "quota_exhausted",
        status: 503,
        message: "Agent Search quota is unavailable.",
      });
      expect((error as Error).message).not.toContain("private quota");
    }
  });

  it("returns an empty result list without fabricating sources", async () => {
    vi.stubGlobal(
      "fetch",
      fetchWithSearchResponse(searchResponse([])),
    );

    const response = await searchEditorialSources("niche topic", {}, {
      ...searchEnvBase,
      GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
    });

    expect(response.results).toEqual([]);
  });

  it("rejects query boundaries before sending provider traffic", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      searchEditorialSources("x", { pageSize: 0 }, {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      }),
    ).rejects.toMatchObject({
      kind: "invalid_request",
      status: 400,
    });
    await expect(
      searchEditorialSources("x".repeat(121), {}, {
        ...searchEnvBase,
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      }),
    ).rejects.toMatchObject({
      kind: "invalid_request",
      status: 400,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("redacts authentication and upstream service failures", async () => {
    for (const [status, kind] of [
      [403, "invalid_key"],
      [503, "provider_error"],
    ] as const) {
      resetGoogleAccessTokenCacheForTests();
      vi.stubGlobal(
        "fetch",
        fetchWithSearchResponse(
          new Response(
            JSON.stringify({
              error: {
                code: status,
                message: "private upstream trace must not escape",
              },
            }),
            {
              status,
              headers: { "Content-Type": "application/json" },
            },
          ),
        ),
      );

      try {
        await searchEditorialSources("culture", {}, {
          ...searchEnvBase,
          GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
        });
        throw new Error("Expected provider failure.");
      } catch (error) {
        expect(error).toBeInstanceOf(AgentSearchError);
        expect(error).toMatchObject({ kind });
        expect((error as Error).message).not.toContain("private upstream");
      }
    }
  });

  it("fails safely when non-secret search configuration is missing", async () => {
    await expect(
      searchEditorialSources("culture", {}, {
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: encodedCredential,
      }),
    ).rejects.toMatchObject({
      kind: "not_configured",
      status: 503,
      message: "Agent Search is not configured.",
    });
  });
});
