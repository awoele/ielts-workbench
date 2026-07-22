import { env } from "cloudflare:workers";
import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import type { ErrorResponse, SessionResponse } from "../../src/shared/contracts";

interface AuthRoutesTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as AuthRoutesTestEnv;
const LOCAL_ORIGIN = "http://localhost:5173";
const LOGIN_URL = `${LOCAL_ORIGIN}/api/v1/auth/login`;
const SESSION_URL = `${LOCAL_ORIGIN}/api/v1/auth/session`;
const LOGOUT_URL = `${LOCAL_ORIGIN}/api/v1/auth/logout`;
const ACCESS_PHRASE = "test-access-phrase";
const CLIENT_IP = "203.0.113.42";

function authRequest(
  url: string,
  init: RequestInit & { origin?: string | null } = {},
): Request {
  const { origin = LOCAL_ORIGIN, headers: initHeaders, ...requestInit } = init;
  const headers = new Headers(initHeaders);

  if (origin !== null) {
    headers.set("Origin", origin);
  }
  headers.set("CF-Connecting-IP", CLIENT_IP);

  return new Request(url, { ...requestInit, headers });
}

async function login(
  accessPhrase: string,
  options: { ip?: string; origin?: string | null } = {},
): Promise<Response> {
  const headers = new Headers({
    "Content-Type": "application/json",
    "CF-Connecting-IP": options.ip ?? CLIENT_IP,
  });

  if (options.origin !== null) {
    headers.set("Origin", options.origin ?? LOCAL_ORIGIN);
  }

  return SELF.fetch(
    new Request(LOGIN_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ access_phrase: accessPhrase }),
    }),
  );
}

function cookiePair(response: Response): string {
  const setCookie = response.headers.get("Set-Cookie");
  expect(setCookie).toBeTruthy();
  return setCookie?.split(";", 1)[0] ?? "";
}

function expectPrivateSecurityHeaders(response: Response): void {
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-security-policy")).toContain(
    "default-src 'self'",
  );
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("permissions-policy")).toBe(
    "camera=(), geolocation=(), microphone=(self)",
  );
  expect(response.headers.has("access-control-allow-origin")).toBe(false);
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

describe("POST /api/v1/auth/login", () => {
  it("returns a generic credential error for a wrong access phrase", async () => {
    const response = await login("definitely-wrong");

    expect(response.status).toBe(401);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "invalid_credentials",
        message: "Access phrase is invalid.",
      },
    });
    expect(response.headers.has("set-cookie")).toBe(false);
    expectPrivateSecurityHeaders(response);
  });

  it("allows an immediate successful retry and clears the failed attempt", async () => {
    const failed = await login("definitely-wrong");
    expect(failed.status).toBe(401);

    const succeeded = await login(ACCESS_PHRASE);
    expect(succeeded.status).toBe(204);
    expect(succeeded.headers.get("set-cookie")).toContain("HttpOnly");

    const attempts = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM login_attempts",
    ).first<{ count: number }>();
    expect(attempts?.count).toBe(0);
  });

  it("rate-limits repeated failures without storing the raw client IP", async () => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await login(`wrong-${attempt}`);
      expect(response.status).toBe(401);
    }

    const blocked = await login("wrong-5");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect(await blocked.json<ErrorResponse>()).toEqual({
      error: {
        code: "login_rate_limited",
        message: "Too many login attempts. Try again later.",
      },
    });

    const rows = await testEnv.DB.prepare(
      "SELECT actor_hash, failure_count, blocked_until FROM login_attempts",
    ).all<Record<string, unknown>>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]?.actor_hash).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(rows.results)).not.toContain(CLIENT_IP);
    expectPrivateSecurityHeaders(blocked);
  });

  it("issues only a hardened HttpOnly cookie after D1 succeeds", async () => {
    const response = await login(ACCESS_PHRASE);
    const setCookie = response.headers.get("Set-Cookie") ?? "";

    expect(response.status).toBe(204);
    expect(setCookie).toMatch(
      /^ielts_session=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=604800$/u,
    );
    const body = await response.text();
    const token = cookiePair(response).slice("ielts_session=".length);
    expect(body).toBe("");
    expect(body).not.toContain(token);
    expect(body).not.toContain(ACCESS_PHRASE);
    expectPrivateSecurityHeaders(response);
  });

  it.each([
    ["malformed JSON", "{", 400, "invalid_json"],
    ["unknown fields", JSON.stringify({ access_phrase: ACCESS_PHRASE, token: "x" }), 400, "invalid_request"],
    ["missing access phrase", JSON.stringify({}), 400, "invalid_request"],
  ])("rejects %s with a stable error", async (_label, body, status, code) => {
    const response = await SELF.fetch(
      authRequest(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    );
    const payload = await response.json<ErrorResponse>();

    expect(response.status).toBe(status);
    expect(payload.error.code).toBe(code);
    expect(typeof payload.error.message).toBe("string");
    expectPrivateSecurityHeaders(response);
  });

  it("rejects invalid UTF-8 without attempting credential verification", async () => {
    const response = await SELF.fetch(
      authRequest(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: new Uint8Array([0xc3, 0x28]),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "invalid_json",
        message: "Request body must be valid JSON.",
      },
    });
    const attempts = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM login_attempts",
    ).first<{ count: number }>();
    expect(attempts?.count).toBe(0);
    expectPrivateSecurityHeaders(response);
  });

  it("rejects bodies larger than 4 KiB before credential verification", async () => {
    const body = JSON.stringify({ access_phrase: "x".repeat(4097) });
    const response = await SELF.fetch(
      authRequest(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    );

    expect(response.status).toBe(413);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "payload_too_large",
        message: "Request body exceeds 4 KiB.",
      },
    });
    const attempts = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM login_attempts",
    ).first<{ count: number }>();
    expect(attempts?.count).toBe(0);
    expectPrivateSecurityHeaders(response);
  });
});

describe("GET /api/v1/auth/session", () => {
  it("reports anonymous state without requiring an Origin header", async () => {
    const response = await SELF.fetch(
      authRequest(SESSION_URL, { origin: null }),
    );

    expect(response.status).toBe(200);
    expect(await response.json<SessionResponse>()).toEqual({
      authenticated: false,
    });
    expectPrivateSecurityHeaders(response);
  });

  it("reports authentication and expiry without exposing the token", async () => {
    const loginResponse = await login(ACCESS_PHRASE);
    const cookie = cookiePair(loginResponse);
    const token = cookie.slice("ielts_session=".length);
    const response = await SELF.fetch(
      authRequest(SESSION_URL, { headers: { Cookie: cookie } }),
    );
    const rawBody = await response.text();
    const body = JSON.parse(rawBody) as SessionResponse;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ authenticated: true });
    expect(body.authenticated && body.expires_at).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u,
    );
    expect(rawBody).not.toContain(token);
    expectPrivateSecurityHeaders(response);
  });
});

describe("POST /api/v1/auth/logout", () => {
  it("revokes an active session and clears the cookie idempotently", async () => {
    const loginResponse = await login(ACCESS_PHRASE);
    const cookie = cookiePair(loginResponse);

    const first = await SELF.fetch(
      authRequest(LOGOUT_URL, {
        method: "POST",
        headers: { Cookie: cookie },
      }),
    );
    expect(first.status).toBe(204);
    expect(first.headers.get("set-cookie")).toBe(
      "ielts_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
    );
    expect(await first.text()).toBe("");
    expectPrivateSecurityHeaders(first);

    const session = await SELF.fetch(
      authRequest(SESSION_URL, { headers: { Cookie: cookie } }),
    );
    expect(await session.json<SessionResponse>()).toEqual({
      authenticated: false,
    });

    const second = await SELF.fetch(
      authRequest(LOGOUT_URL, {
        method: "POST",
        headers: { Cookie: cookie },
      }),
    );
    expect(second.status).toBe(204);
    expect(second.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("auth origin defenses", () => {
  it.each([
    ["missing", null],
    ["sibling GitHub Pages", "https://awoele.github.io"],
    ["lookalike localhost", "http://localhost.evil.test:5173"],
  ])("rejects %s mutation origins", async (_label, origin) => {
    const response = await login(ACCESS_PHRASE, { origin });

    expect(response.status).toBe(403);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "invalid_origin",
        message: "Request origin is not allowed.",
      },
    });
    expectPrivateSecurityHeaders(response);
  });

  it("rejects a present mismatched Origin on session GET", async () => {
    const response = await SELF.fetch(
      authRequest(SESSION_URL, { origin: "https://awoele.github.io" }),
    );

    expect(response.status).toBe(403);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "invalid_origin",
    );
    expectPrivateSecurityHeaders(response);
  });
});
