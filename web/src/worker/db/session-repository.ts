export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const PRIMARY_ACCOUNT_ID = "primary";
const LAST_USED_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

export interface SessionRecord {
  accountId: typeof PRIMARY_ACCOUNT_ID;
  tokenHash: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string;
}

interface SessionRow {
  account_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string;
}

function assertTokenHash(tokenHash: string): void {
  if (!SHA256_HEX_PATTERN.test(tokenHash)) {
    throw new TypeError("tokenHash must be a SHA-256 hex digest");
  }
}

function toIsoString(value: Date): string {
  if (!Number.isFinite(value.getTime())) {
    throw new TypeError("now must be a valid Date");
  }

  return value.toISOString();
}

function toSessionRecord(row: SessionRow): SessionRecord {
  if (row.account_id !== PRIMARY_ACCOUNT_ID) {
    throw new Error("D1 returned an unsupported session account");
  }
  return {
    accountId: PRIMARY_ACCOUNT_ID,
    tokenHash: row.token_hash,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
  };
}

export class SessionRepository {
  constructor(private readonly db: D1Database) {}

  async create(
    tokenHash: string,
    now: Date = new Date(),
  ): Promise<SessionRecord> {
    assertTokenHash(tokenHash);
    const createdAt = toIsoString(now);
    const expiresAt = toIsoString(new Date(now.getTime() + SESSION_TTL_MS));

    await this.db
      .prepare(
        `INSERT INTO sessions (
           token_hash,
           account_id,
           created_at,
           expires_at,
           revoked_at,
           last_used_at
         ) VALUES (?, ?, ?, ?, NULL, ?)`,
      )
      .bind(
        tokenHash,
        PRIMARY_ACCOUNT_ID,
        createdAt,
        expiresAt,
        createdAt,
      )
      .run();

    return {
      accountId: PRIMARY_ACCOUNT_ID,
      tokenHash,
      createdAt,
      expiresAt,
      revokedAt: null,
      lastUsedAt: createdAt,
    };
  }

  async findValid(
    tokenHash: string,
    now: Date = new Date(),
  ): Promise<SessionRecord | null> {
    assertTokenHash(tokenHash);
    const nowIso = toIsoString(now);
    const refreshThreshold = toIsoString(
      new Date(now.getTime() - LAST_USED_REFRESH_INTERVAL_MS),
    );

    await this.db
      .prepare(
        `UPDATE sessions
         SET last_used_at = ?
         WHERE token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > ?
           AND last_used_at <= ?`,
      )
      .bind(nowIso, tokenHash, nowIso, refreshThreshold)
      .run();

    const row = await this.db
      .prepare(
        `SELECT account_id, token_hash, created_at, expires_at, revoked_at,
                last_used_at
         FROM sessions
         WHERE token_hash = ?
           AND revoked_at IS NULL
           AND expires_at > ?
         LIMIT 1`,
      )
      .bind(tokenHash, nowIso)
      .first<SessionRow>();

    return row === null ? null : toSessionRecord(row);
  }

  async revoke(tokenHash: string, now: Date = new Date()): Promise<void> {
    assertTokenHash(tokenHash);
    const revokedAt = toIsoString(now);

    await this.db
      .prepare(
        `UPDATE sessions
         SET revoked_at = ?
         WHERE token_hash = ?
           AND revoked_at IS NULL`,
      )
      .bind(revokedAt, tokenHash)
      .run();
  }
}
