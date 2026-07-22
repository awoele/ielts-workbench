export const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_BLOCK_DURATION_MS = 15 * 60 * 1000;
export const LOGIN_FAILURE_LIMIT = 5;

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/u;
const MISSING_IP_ACTOR = "missing-cf-connecting-ip";
const textEncoder = new TextEncoder();

export interface LoginRateLimitStatus {
  blocked: boolean;
  blockedUntil: string | null;
  failureCount: number;
  retryAfterSeconds: number | null;
}

interface LoginAttemptRow {
  actor_hash: string;
  window_started_at: string;
  failure_count: number;
  blocked_until: string | null;
}

function assertSha256Hex(value: string, label: string): void {
  if (!SHA256_HEX_PATTERN.test(value)) {
    throw new TypeError(`${label} must be a SHA-256 hex digest`);
  }
}

function assertValidDate(value: Date, label: string): number {
  const timestamp = value.getTime();

  if (!Number.isFinite(timestamp)) {
    throw new TypeError(`${label} must be a valid Date`);
  }

  return timestamp;
}

function decodeHex(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length / 2);

  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }

  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";

  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }

  return hex;
}

function toStatus(
  row: LoginAttemptRow | null,
  actorHash: string,
  nowTimestamp: number,
): LoginRateLimitStatus {
  if (row === null) {
    return {
      blocked: false,
      blockedUntil: null,
      failureCount: 0,
      retryAfterSeconds: null,
    };
  }

  assertSha256Hex(row.actor_hash, "stored actorHash");

  if (row.actor_hash !== actorHash) {
    throw new Error("D1 returned a login-attempt row for the wrong actor");
  }

  if (!Number.isInteger(row.failure_count) || row.failure_count < 0) {
    throw new Error("D1 returned an invalid login failure count");
  }

  if (row.blocked_until === null) {
    return {
      blocked: false,
      blockedUntil: null,
      failureCount: row.failure_count,
      retryAfterSeconds: null,
    };
  }

  const blockedUntilTimestamp = Date.parse(row.blocked_until);

  if (!Number.isFinite(blockedUntilTimestamp)) {
    throw new Error("D1 returned an invalid login block expiry");
  }

  if (blockedUntilTimestamp <= nowTimestamp) {
    return {
      blocked: false,
      blockedUntil: null,
      failureCount: row.failure_count,
      retryAfterSeconds: null,
    };
  }

  return {
    blocked: true,
    blockedUntil: row.blocked_until,
    failureCount: row.failure_count,
    retryAfterSeconds: Math.ceil(
      (blockedUntilTimestamp - nowTimestamp) / 1000,
    ),
  };
}

/**
 * Produces the only actor identifier that may be persisted for login limits.
 * The access verifier is decoded to its 32 digest bytes before it becomes the
 * HMAC key, and neither the source address nor the anonymous placeholder is
 * returned or written to D1.
 */
export async function deriveLoginActorHash(
  request: Request,
  accessVerifier: string,
): Promise<string> {
  assertSha256Hex(accessVerifier, "accessVerifier");
  const connectingIp = request.headers.get("CF-Connecting-IP")?.trim();
  const actor = connectingIp === undefined || connectingIp.length === 0
    ? MISSING_IP_ACTOR
    : connectingIp;
  const key = await crypto.subtle.importKey(
    "raw",
    decodeHex(accessVerifier),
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

export class LoginRateLimiter {
  constructor(private readonly db: D1Database) {}

  async check(
    actorHash: string,
    now: Date = new Date(),
  ): Promise<LoginRateLimitStatus> {
    assertSha256Hex(actorHash, "actorHash");
    const nowTimestamp = assertValidDate(now, "now");
    const row = await this.db
      .prepare(
        `SELECT actor_hash, window_started_at, failure_count, blocked_until
         FROM login_attempts
         WHERE actor_hash = ?
         LIMIT 1`,
      )
      .bind(actorHash)
      .first<LoginAttemptRow>();

    return toStatus(row, actorHash, nowTimestamp);
  }

  async recordFailure(
    actorHash: string,
    now: Date = new Date(),
  ): Promise<LoginRateLimitStatus> {
    assertSha256Hex(actorHash, "actorHash");
    const nowTimestamp = assertValidDate(now, "now");
    const nowIso = new Date(nowTimestamp).toISOString();
    const windowCutoffIso = new Date(
      nowTimestamp - LOGIN_FAILURE_WINDOW_MS,
    ).toISOString();
    const blockedUntilIso = new Date(
      nowTimestamp + LOGIN_BLOCK_DURATION_MS,
    ).toISOString();

    // All failure-window decisions and the increment happen in one SQLite
    // statement. Concurrent requests cannot overwrite one another with a
    // stale count read in JavaScript.
    const row = await this.db
      .prepare(
        `INSERT INTO login_attempts (
           actor_hash,
           window_started_at,
           failure_count,
           blocked_until
         ) VALUES (?, ?, 1, NULL)
         ON CONFLICT(actor_hash) DO UPDATE SET
           window_started_at = CASE
             WHEN login_attempts.blocked_until IS NOT NULL
               AND login_attempts.blocked_until > ?
               THEN login_attempts.window_started_at
             WHEN login_attempts.window_started_at <= ?
               THEN excluded.window_started_at
             ELSE login_attempts.window_started_at
           END,
           failure_count = CASE
             WHEN login_attempts.blocked_until IS NOT NULL
               AND login_attempts.blocked_until > ?
               THEN login_attempts.failure_count
             WHEN login_attempts.window_started_at <= ?
               THEN 1
             ELSE login_attempts.failure_count + 1
           END,
           blocked_until = CASE
             WHEN login_attempts.blocked_until IS NOT NULL
               AND login_attempts.blocked_until > ?
               THEN login_attempts.blocked_until
             WHEN login_attempts.window_started_at <= ?
               THEN NULL
             WHEN login_attempts.failure_count + 1 >= ?
               THEN ?
             ELSE NULL
           END
         RETURNING actor_hash, window_started_at, failure_count, blocked_until`,
      )
      .bind(
        actorHash,
        nowIso,
        nowIso,
        windowCutoffIso,
        nowIso,
        windowCutoffIso,
        nowIso,
        windowCutoffIso,
        LOGIN_FAILURE_LIMIT,
        blockedUntilIso,
      )
      .first<LoginAttemptRow>();

    if (row === null) {
      throw new Error("D1 did not return the updated login-attempt row");
    }

    return toStatus(row, actorHash, nowTimestamp);
  }

  async clear(actorHash: string): Promise<void> {
    assertSha256Hex(actorHash, "actorHash");

    await this.db
      .prepare("DELETE FROM login_attempts WHERE actor_hash = ?")
      .bind(actorHash)
      .run();
  }
}
