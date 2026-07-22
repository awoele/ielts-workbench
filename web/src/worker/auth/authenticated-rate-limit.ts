export const AUTHENTICATED_RATE_WINDOW_MS = 60 * 1000;

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/u;
const SCOPE_PATTERN = /^[a-z0-9_]{1,48}$/u;

interface RateLimitRow {
  window_started_at: string;
  request_count: number;
}

export interface AuthenticatedRateLimitStatus {
  allowed: boolean;
  requestCount: number;
  retryAfterSeconds: number | null;
}

function assertValidInput(subjectHash: string, scope: string): void {
  if (!SHA256_HEX_PATTERN.test(subjectHash)) {
    throw new TypeError("subjectHash must be a SHA-256 hex digest");
  }
  if (!SCOPE_PATTERN.test(scope)) {
    throw new TypeError("scope must be a stable lowercase identifier");
  }
}

export class AuthenticatedRateLimiter {
  constructor(private readonly db: D1Database) {}

  async consume(
    subjectHash: string,
    scope: string,
    limit: number,
    now: Date = new Date(),
  ): Promise<AuthenticatedRateLimitStatus> {
    assertValidInput(subjectHash, scope);
    if (!Number.isInteger(limit) || limit < 1) {
      throw new TypeError("limit must be a positive integer");
    }

    const nowTimestamp = now.getTime();
    if (!Number.isFinite(nowTimestamp)) {
      throw new TypeError("now must be a valid Date");
    }

    const nowIso = now.toISOString();
    const cutoffIso = new Date(
      nowTimestamp - AUTHENTICATED_RATE_WINDOW_MS,
    ).toISOString();
    const row = await this.db
      .prepare(
        `INSERT INTO authenticated_rate_limits (
           subject_hash,
           scope,
           window_started_at,
           request_count
         ) VALUES (?, ?, ?, 1)
         ON CONFLICT(subject_hash, scope) DO UPDATE SET
           window_started_at = CASE
             WHEN authenticated_rate_limits.window_started_at <= ?
               THEN excluded.window_started_at
             ELSE authenticated_rate_limits.window_started_at
           END,
           request_count = CASE
             WHEN authenticated_rate_limits.window_started_at <= ?
               THEN 1
             ELSE authenticated_rate_limits.request_count + 1
           END
         RETURNING window_started_at, request_count`,
      )
      .bind(subjectHash, scope, nowIso, cutoffIso, cutoffIso)
      .first<RateLimitRow>();

    if (row === null) {
      throw new Error("D1 did not return the authenticated rate-limit row");
    }
    const windowStartedAt = Date.parse(row.window_started_at);
    if (!Number.isFinite(windowStartedAt)) {
      throw new Error("D1 returned an invalid rate-limit window");
    }

    const allowed = row.request_count <= limit;
    return {
      allowed,
      requestCount: row.request_count,
      retryAfterSeconds: allowed
        ? null
        : Math.max(
            1,
            Math.ceil(
              (windowStartedAt + AUTHENTICATED_RATE_WINDOW_MS - nowTimestamp) /
                1000,
            ),
          ),
    };
  }
}
