import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import {
  SESSION_TTL_MS,
  SessionRepository,
} from "../../src/worker/db/session-repository";
import {
  clearSessionCookie,
  createSessionCookie,
  SESSION_MAX_AGE_SECONDS,
} from "../../src/worker/auth/cookies";
import {
  constantTimeEqual32,
  createSessionToken,
  hashSessionToken,
  sha256Hex,
  verifyAccessPhrase,
} from "../../src/worker/auth/crypto";
import {
  issueSession,
  readSession,
  requireSession,
  revokeSession,
  SessionRequiredError,
} from "../../src/worker/auth/session";

interface AuthStorageTestEnv {
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
}

interface StoredSessionRow {
  account_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string;
}

const testEnv = env as unknown as AuthStorageTestEnv;
const TEST_ACCESS_VERIFIER =
  "23cf64ab1a1f9893c933f5a0b081be728bbc864bade5f4f0ef5ee31bd010a1fc";
const BASE_TIME = new Date("2026-07-22T08:00:00.000Z");

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/") + "=";
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function readStoredSessions(): Promise<StoredSessionRow[]> {
  const result = await testEnv.DB.prepare(
    `SELECT account_id, token_hash, created_at, expires_at, revoked_at,
            last_used_at
     FROM sessions
     ORDER BY created_at`,
  ).all<StoredSessionRow>();

  return result.results;
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

describe("SessionRepository", () => {
  it("stores only the SHA-256 token hash with an exact seven-day expiry", async () => {
    const rawToken = "session-token-visible-only-to-the-cookie-writer";
    const accessPhrase = "phrase-that-must-never-enter-d1";
    const tokenHash = await sha256Hex(rawToken);
    const repository = new SessionRepository(testEnv.DB);

    const session = await repository.create(tokenHash, BASE_TIME);
    const rows = await readStoredSessions();

    expect(session).toEqual({
      accountId: "primary",
      tokenHash,
      createdAt: BASE_TIME.toISOString(),
      expiresAt: new Date(BASE_TIME.getTime() + SESSION_TTL_MS).toISOString(),
      revokedAt: null,
      lastUsedAt: BASE_TIME.toISOString(),
    });
    expect(rows).toEqual([
      {
        account_id: "primary",
        token_hash: tokenHash,
        created_at: BASE_TIME.toISOString(),
        expires_at: new Date(
          BASE_TIME.getTime() + SESSION_TTL_MS,
        ).toISOString(),
        revoked_at: null,
        last_used_at: BASE_TIME.toISOString(),
      },
    ]);

    const serializedDatabaseResults = JSON.stringify(rows);
    expect(serializedDatabaseResults).not.toContain(rawToken);
    expect(serializedDatabaseResults).not.toContain(accessPhrase);
  });

  it("rejects a raw token instead of accidentally persisting it", async () => {
    const repository = new SessionRepository(testEnv.DB);

    await expect(
      repository.create("this-is-a-raw-session-token", BASE_TIME),
    ).rejects.toThrow("tokenHash must be a SHA-256 hex digest");
    expect(await readStoredSessions()).toEqual([]);
  });

  it("returns a valid session without refreshing last_used_at before one hour", async () => {
    const tokenHash = await sha256Hex("valid-session");
    const repository = new SessionRepository(testEnv.DB);
    await repository.create(tokenHash, BASE_TIME);

    const found = await repository.findValid(
      tokenHash,
      new Date(BASE_TIME.getTime() + 59 * 60 * 1000),
    );

    expect(found?.lastUsedAt).toBe(BASE_TIME.toISOString());
    expect((await readStoredSessions())[0]?.last_used_at).toBe(
      BASE_TIME.toISOString(),
    );
  });

  it("refreshes last_used_at once the one-hour threshold is reached", async () => {
    const tokenHash = await sha256Hex("hourly-session");
    const repository = new SessionRepository(testEnv.DB);
    const firstRefresh = new Date(BASE_TIME.getTime() + 60 * 60 * 1000);
    await repository.create(tokenHash, BASE_TIME);

    const first = await repository.findValid(tokenHash, firstRefresh);
    const second = await repository.findValid(
      tokenHash,
      new Date(firstRefresh.getTime() + 59 * 60 * 1000),
    );

    expect(first?.lastUsedAt).toBe(firstRefresh.toISOString());
    expect(second?.lastUsedAt).toBe(firstRefresh.toISOString());
    expect((await readStoredSessions())[0]?.last_used_at).toBe(
      firstRefresh.toISOString(),
    );
  });

  it("rejects a session at and after its expiry", async () => {
    const tokenHash = await sha256Hex("expired-session");
    const repository = new SessionRepository(testEnv.DB);
    await repository.create(tokenHash, BASE_TIME);

    expect(
      await repository.findValid(
        tokenHash,
        new Date(BASE_TIME.getTime() + SESSION_TTL_MS),
      ),
    ).toBeNull();
    expect(
      await repository.findValid(
        tokenHash,
        new Date(BASE_TIME.getTime() + SESSION_TTL_MS + 1),
      ),
    ).toBeNull();
  });

  it("revokes idempotently and rejects the revoked session", async () => {
    const tokenHash = await sha256Hex("revoked-session");
    const repository = new SessionRepository(testEnv.DB);
    const revokedAt = new Date(BASE_TIME.getTime() + 30 * 60 * 1000);
    await repository.create(tokenHash, BASE_TIME);

    await repository.revoke(tokenHash, revokedAt);
    await repository.revoke(
      tokenHash,
      new Date(revokedAt.getTime() + 10 * 60 * 1000),
    );

    expect(
      await repository.findValid(
        tokenHash,
        new Date(revokedAt.getTime() + 20 * 60 * 1000),
      ),
    ).toBeNull();
    expect((await readStoredSessions())[0]?.revoked_at).toBe(
      revokedAt.toISOString(),
    );
  });

  it("returns null for a well-formed hash that is not stored", async () => {
    const repository = new SessionRepository(testEnv.DB);
    const tokenHash = await sha256Hex("missing-session");

    expect(await repository.findValid(tokenHash, BASE_TIME)).toBeNull();
  });
});

describe("authentication cryptography", () => {
  it("uses the fixed test verifier instead of a developer secret", () => {
    expect(testEnv.AUTH_ACCESS_VERIFIER === TEST_ACCESS_VERIFIER).toBe(true);
  });

  it("verifies the access phrase against its SHA-256 verifier", async () => {
    const phrase = "correct horse battery staple";
    const verifier = await sha256Hex(phrase);

    expect(await verifyAccessPhrase(phrase, verifier)).toBe(true);
    expect(await verifyAccessPhrase("wrong phrase", verifier)).toBe(false);
    expect(await verifyAccessPhrase(phrase, "not-a-valid-verifier")).toBe(
      false,
    );
  });

  it("compares exactly 32-byte values and rejects length mismatches", () => {
    const bytes = new Uint8Array(32).fill(17);
    const changed = bytes.slice();
    changed[31] = 18;

    expect(constantTimeEqual32(bytes, bytes.slice())).toBe(true);
    expect(constantTimeEqual32(bytes, changed)).toBe(false);
    expect(constantTimeEqual32(bytes, bytes.slice(0, 31))).toBe(false);
    expect(constantTimeEqual32(bytes.slice(0, 31), bytes)).toBe(false);
  });

  it("creates unique 32-byte base64url session tokens", () => {
    const tokens = Array.from({ length: 16 }, () => createSessionToken());

    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
      expect(decodeBase64Url(token)).toHaveLength(32);
    }
  });
});

describe("session lifecycle", () => {
  it("issues a raw token while persisting only its hash", async () => {
    const repository = new SessionRepository(testEnv.DB);

    const issued = await issueSession(repository, BASE_TIME);
    const rows = await readStoredSessions();

    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(await hashSessionToken(issued.token));
    expect(JSON.stringify(rows)).not.toContain(issued.token);
    expect(issued.session.tokenHash).toBe(rows[0]?.token_hash);
  });

  it("creates a hardened seven-day cookie and an equally scoped clear cookie", () => {
    const token = createSessionToken();

    expect(createSessionCookie(token)).toBe(
      `ielts_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    );
    expect(clearSessionCookie()).toBe(
      "ielts_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
    );
    expect(createSessionCookie(token, { secure: false })).toBe(
      `ielts_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    );
    expect(clearSessionCookie({ secure: false })).toBe(
      "ielts_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
    );
  });

  it("reads and requires a valid cookie-backed session", async () => {
    const repository = new SessionRepository(testEnv.DB);
    const issued = await issueSession(repository, BASE_TIME);
    const request = new Request("https://example.test/api/v1/auth/session", {
      headers: { Cookie: `ielts_session=${issued.token}` },
    });
    const lookupTime = new Date(BASE_TIME.getTime() + 5 * 60 * 1000);

    expect(await readSession(request, repository, lookupTime)).toEqual(
      issued.session,
    );
    expect(await requireSession(request, repository, lookupTime)).toEqual(
      issued.session,
    );
  });

  it("rejects missing authentication and revokes a cookie-backed session", async () => {
    const repository = new SessionRepository(testEnv.DB);
    const missingRequest = new Request(
      "https://example.test/api/v1/auth/session",
    );

    await expect(
      requireSession(missingRequest, repository, BASE_TIME),
    ).rejects.toBeInstanceOf(SessionRequiredError);

    const issued = await issueSession(repository, BASE_TIME);
    const authenticatedRequest = new Request(
      "https://example.test/api/v1/auth/logout",
      { headers: { Cookie: `ielts_session=${issued.token}` } },
    );
    await revokeSession(
      authenticatedRequest,
      repository,
      new Date(BASE_TIME.getTime() + 10 * 60 * 1000),
    );

    expect(
      await readSession(
        authenticatedRequest,
        repository,
        new Date(BASE_TIME.getTime() + 20 * 60 * 1000),
      ),
    ).toBeNull();
  });
});
