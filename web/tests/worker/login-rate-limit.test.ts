import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import {
  deriveLoginActorHash,
  LOGIN_BLOCK_DURATION_MS,
  LOGIN_FAILURE_WINDOW_MS,
  LoginRateLimiter,
} from "../../src/worker/auth/login-rate-limit";

interface LoginRateLimitTestEnv {
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
}

interface LoginAttemptRow {
  actor_hash: string;
  window_started_at: string;
  failure_count: number;
  blocked_until: string | null;
}

const testEnv = env as unknown as LoginRateLimitTestEnv;
const BASE_TIME = new Date("2026-07-22T09:00:00.000Z");
const TEST_IP = "203.0.113.42";
const textEncoder = new TextEncoder();

function decodeHex(value: string): Uint8Array {
  return Uint8Array.from(
    value.match(/.{2}/gu) ?? [],
    (pair) => Number.parseInt(pair, 16),
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

async function expectedActorHash(actor: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    decodeHex(testEnv.AUTH_ACCESS_VERIFIER),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(actor),
  );

  return bytesToHex(new Uint8Array(signature));
}

async function readRows(): Promise<LoginAttemptRow[]> {
  const result = await testEnv.DB.prepare(
    `SELECT actor_hash, window_started_at, failure_count, blocked_until
     FROM login_attempts
     ORDER BY actor_hash`,
  ).all<LoginAttemptRow>();

  return result.results;
}

beforeEach(async () => {
  await testEnv.DB.prepare("DELETE FROM login_attempts").run();
});

describe("deriveLoginActorHash", () => {
  it("HMACs CF-Connecting-IP with the verifier and never returns the raw IP", async () => {
    const request = new Request("https://example.test/api/v1/auth/login", {
      headers: { "CF-Connecting-IP": TEST_IP },
    });

    const actorHash = await deriveLoginActorHash(
      request,
      testEnv.AUTH_ACCESS_VERIFIER,
    );

    expect(actorHash).toBe(await expectedActorHash(TEST_IP));
    expect(actorHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(actorHash).not.toContain(TEST_IP);
  });

  it("uses one stable anonymous placeholder when the IP header is missing or empty", async () => {
    const missing = new Request("https://example.test/api/v1/auth/login");
    const empty = new Request("https://example.test/api/v1/auth/login", {
      headers: { "CF-Connecting-IP": "   " },
    });

    const missingHash = await deriveLoginActorHash(
      missing,
      testEnv.AUTH_ACCESS_VERIFIER,
    );
    const emptyHash = await deriveLoginActorHash(
      empty,
      testEnv.AUTH_ACCESS_VERIFIER,
    );

    expect(missingHash).toBe(emptyHash);
    expect(missingHash).toBe(
      await expectedActorHash("missing-cf-connecting-ip"),
    );
    expect(missingHash).not.toContain("missing-cf-connecting-ip");
  });

  it("rejects anything other than a canonical SHA-256 verifier", async () => {
    const request = new Request("https://example.test/api/v1/auth/login", {
      headers: { "CF-Connecting-IP": TEST_IP },
    });

    await expect(
      deriveLoginActorHash(request, "not-a-sha256-verifier"),
    ).rejects.toThrow("accessVerifier must be a SHA-256 hex digest");
    await expect(
      deriveLoginActorHash(
        request,
        testEnv.AUTH_ACCESS_VERIFIER.toUpperCase(),
      ),
    ).rejects.toThrow("accessVerifier must be a SHA-256 hex digest");
  });
});

describe("LoginRateLimiter", () => {
  it("allows four failures and blocks immediately after the fifth for 15 minutes", async () => {
    const actorHash = await expectedActorHash(TEST_IP);
    const limiter = new LoginRateLimiter(testEnv.DB);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const status = await limiter.recordFailure(
        actorHash,
        new Date(BASE_TIME.getTime() + attempt * 1000),
      );

      expect(status).toEqual({
        blocked: false,
        blockedUntil: null,
        failureCount: attempt,
        retryAfterSeconds: null,
      });
    }

    const fifthAt = new Date(BASE_TIME.getTime() + 5000);
    const fifth = await limiter.recordFailure(actorHash, fifthAt);
    const expectedBlockedUntil = new Date(
      fifthAt.getTime() + LOGIN_BLOCK_DURATION_MS,
    ).toISOString();

    expect(fifth).toEqual({
      blocked: true,
      blockedUntil: expectedBlockedUntil,
      failureCount: 5,
      retryAfterSeconds: 15 * 60,
    });
    expect(await readRows()).toEqual([
      {
        actor_hash: actorHash,
        window_started_at: new Date(BASE_TIME.getTime() + 1000).toISOString(),
        failure_count: 5,
        blocked_until: expectedBlockedUntil,
      },
    ]);
    expect(JSON.stringify(await readRows())).not.toContain(TEST_IP);
  });

  it("reports an existing block without extending it and allows at exact expiry", async () => {
    const actorHash = await expectedActorHash(TEST_IP);
    const limiter = new LoginRateLimiter(testEnv.DB);
    const fifthAt = new Date(BASE_TIME.getTime() + 4000);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await limiter.recordFailure(
        actorHash,
        new Date(BASE_TIME.getTime() + attempt * 1000),
      );
    }

    const blockedUntil = new Date(
      fifthAt.getTime() + LOGIN_BLOCK_DURATION_MS,
    );
    const duringBlock = await limiter.check(
      actorHash,
      new Date(blockedUntil.getTime() - 1),
    );

    expect(duringBlock.blocked).toBe(true);
    expect(duringBlock.blockedUntil).toBe(blockedUntil.toISOString());
    expect(duringBlock.retryAfterSeconds).toBe(1);
    expect(await limiter.check(actorHash, blockedUntil)).toEqual({
      blocked: false,
      blockedUntil: null,
      failureCount: 5,
      retryAfterSeconds: null,
    });
  });

  it("starts a fresh failure window at the exact 15-minute boundary", async () => {
    const actorHash = await expectedActorHash(TEST_IP);
    const limiter = new LoginRateLimiter(testEnv.DB);

    await limiter.recordFailure(actorHash, BASE_TIME);
    await limiter.recordFailure(
      actorHash,
      new Date(BASE_TIME.getTime() + LOGIN_FAILURE_WINDOW_MS - 1),
    );
    const resetAt = new Date(BASE_TIME.getTime() + LOGIN_FAILURE_WINDOW_MS);
    const status = await limiter.recordFailure(actorHash, resetAt);

    expect(status).toEqual({
      blocked: false,
      blockedUntil: null,
      failureCount: 1,
      retryAfterSeconds: null,
    });
    expect(await readRows()).toEqual([
      {
        actor_hash: actorHash,
        window_started_at: resetAt.toISOString(),
        failure_count: 1,
        blocked_until: null,
      },
    ]);
  });

  it("uses one atomic upsert so concurrent failures cannot lose increments", async () => {
    const actorHash = await expectedActorHash(TEST_IP);
    const limiter = new LoginRateLimiter(testEnv.DB);

    await Promise.all(
      Array.from({ length: 5 }, () =>
        limiter.recordFailure(actorHash, BASE_TIME),
      ),
    );

    expect(await limiter.check(actorHash, BASE_TIME)).toEqual({
      blocked: true,
      blockedUntil: new Date(
        BASE_TIME.getTime() + LOGIN_BLOCK_DURATION_MS,
      ).toISOString(),
      failureCount: 5,
      retryAfterSeconds: 900,
    });
    expect((await readRows())[0]?.failure_count).toBe(5);
  });

  it("deletes the actor row after a successful login", async () => {
    const actorHash = await expectedActorHash(TEST_IP);
    const limiter = new LoginRateLimiter(testEnv.DB);
    await limiter.recordFailure(actorHash, BASE_TIME);

    await limiter.clear(actorHash);

    expect(await readRows()).toEqual([]);
    expect(await limiter.check(actorHash, BASE_TIME)).toEqual({
      blocked: false,
      blockedUntil: null,
      failureCount: 0,
      retryAfterSeconds: null,
    });
  });

  it("rejects malformed actor hashes before every D1 operation", async () => {
    const limiter = new LoginRateLimiter(testEnv.DB);
    const invalidHash = `${TEST_IP}-must-not-be-stored`;

    await expect(limiter.check(invalidHash, BASE_TIME)).rejects.toThrow(
      "actorHash must be a SHA-256 hex digest",
    );
    await expect(
      limiter.recordFailure(invalidHash, BASE_TIME),
    ).rejects.toThrow("actorHash must be a SHA-256 hex digest");
    await expect(limiter.clear(invalidHash)).rejects.toThrow(
      "actorHash must be a SHA-256 hex digest",
    );
    expect(await readRows()).toEqual([]);
  });
});
