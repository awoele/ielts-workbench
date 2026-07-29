import {
  AttemptIdentifierSchema,
  AttemptImportRecordSchema,
  AttemptRecordSchema,
  type AttemptImportRecord,
  type AttemptRecord,
} from "../../shared/attempts";

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/u;

interface AttemptRow {
  attempt_id: string;
  practice_id: string;
  title: string | null;
  skill: string | null;
  marking_mode: string;
  submitted_at: string;
  received_at: string;
  server_sequence: number;
  correct_count: number;
  total_count: number;
  question_results_json: string;
  content_hash: string;
}

type AttemptContent = Omit<
  AttemptRecord,
  "received_at" | "server_sequence"
>;

export type ServerMarkedAttemptInput = Omit<
  AttemptContent,
  "marking_mode" | "submitted_at"
>;

export interface AttemptListPage {
  records: AttemptRecord[];
  nextAfter: number;
  hasMore: boolean;
  syncSequence: number;
}

export interface AttemptLatestWindow {
  records: AttemptRecord[];
  truncated: boolean;
  syncSequence: number;
}

export class AttemptConflictError extends Error {
  constructor(readonly attemptId: string) {
    super("attempt_id_conflict");
    this.name = "AttemptConflictError";
  }
}

function toIsoString(value: Date): string {
  if (!Number.isFinite(value.getTime())) {
    throw new TypeError("now must be a valid Date");
  }
  return value.toISOString();
}

function assertContentHash(value: string): void {
  if (!SHA256_HEX_PATTERN.test(value)) {
    throw new Error("D1 returned an invalid attempt content hash");
  }
}

function toAttemptRecord(row: AttemptRow): AttemptRecord {
  assertContentHash(row.content_hash);
  return AttemptRecordSchema.parse({
    attempt_id: row.attempt_id,
    practice_id: row.practice_id,
    title: row.title,
    skill: row.skill,
    marking_mode: row.marking_mode,
    submitted_at: row.submitted_at,
    received_at: row.received_at,
    server_sequence: row.server_sequence,
    correct: row.correct_count,
    total: row.total_count,
    question_results: JSON.parse(row.question_results_json) as unknown,
  });
}

function canonicalHashPayload(content: AttemptContent): string {
  return JSON.stringify({
    attempt_id: content.attempt_id,
    practice_id: content.practice_id,
    title: content.title,
    skill: content.skill,
    marking_mode: content.marking_mode,
    // A server timestamp is receipt metadata, not client-controlled content.
    submitted_at:
      content.marking_mode === "server_marked"
        ? null
        : content.submitted_at,
    correct: content.correct,
    total: content.total,
    question_results: content.question_results.map((result) => ({
      question_id: result.question_id,
      task_type: result.task_type,
      correct: result.correct,
    })),
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function validateAccountId(accountId: string): string {
  return AttemptIdentifierSchema.parse(accountId);
}

export class AttemptRepository {
  constructor(private readonly db: D1Database) {}

  private async findStored(
    accountId: string,
    attemptId: string,
  ): Promise<{ record: AttemptRecord; contentHash: string } | null> {
    const row = await this.db
      .prepare(
        `SELECT attempt_id, practice_id, title, skill, marking_mode,
                submitted_at, received_at, server_sequence, correct_count,
                total_count, question_results_json, content_hash
         FROM learner_attempts
         WHERE account_id = ? AND attempt_id = ?
         LIMIT 1`,
      )
      .bind(accountId, attemptId)
      .first<AttemptRow>();
    if (row === null) {
      return null;
    }
    assertContentHash(row.content_hash);
    return { record: toAttemptRecord(row), contentHash: row.content_hash };
  }

  private async persistBatch(
    accountIdInput: string,
    contents: AttemptContent[],
    now: Date,
  ): Promise<AttemptRecord[]> {
    const accountId = validateAccountId(accountIdInput);
    const receivedAt = toIsoString(now);
    const prepared = await Promise.all(
      contents.map(async (content) => ({
        content,
        contentHash: await sha256Hex(canonicalHashPayload(content)),
      })),
    );

    // D1 Workers may only have a small number of concurrent database
    // operations. Imports contain up to 25 records, so keep point reads
    // sequential instead of fanning them all out at once.
    const existing: Array<{
      record: AttemptRecord;
      contentHash: string;
    } | null> = [];
    for (const { content } of prepared) {
      existing.push(await this.findStored(accountId, content.attempt_id));
    }
    for (const [index, stored] of existing.entries()) {
      if (
        stored !== null &&
        stored.contentHash !== prepared[index]?.contentHash
      ) {
        throw new AttemptConflictError(
          prepared[index]?.content.attempt_id ?? "unknown",
        );
      }
    }

    const newEntries = prepared.filter((_entry, index) => existing[index] === null);
    if (newEntries.length > 0) {
      await this.db.batch(
        newEntries.map(({ content, contentHash }) =>
          this.db
            .prepare(
              `INSERT OR IGNORE INTO learner_attempts (
                 account_id, attempt_id, practice_id, title, skill,
                 marking_mode, submitted_at, received_at, server_sequence,
                 correct_count, total_count, question_results_json,
                 content_hash
               )
               SELECT ?, ?, ?, ?, ?, ?, ?, ?,
                      COALESCE((SELECT MAX(server_sequence) + 1
                                FROM learner_attempts), 1),
                      ?, ?, ?, ?`,
            )
            .bind(
              accountId,
              content.attempt_id,
              content.practice_id,
              content.title,
              content.skill,
              content.marking_mode,
              content.submitted_at,
              receivedAt,
              content.correct,
              content.total,
              JSON.stringify(content.question_results),
              contentHash,
            ),
        ),
      );
    }

    const storedRecords: Array<{
      record: AttemptRecord;
      contentHash: string;
    } | null> = [];
    for (const { content } of prepared) {
      storedRecords.push(await this.findStored(accountId, content.attempt_id));
    }
    return storedRecords.map((stored, index) => {
      const expected = prepared[index];
      if (stored === null || expected === undefined) {
        throw new Error("D1 did not return the persisted attempt");
      }
      if (stored.contentHash !== expected.contentHash) {
        throw new AttemptConflictError(expected.content.attempt_id);
      }
      return stored.record;
    });
  }

  async importBatch(
    accountId: string,
    records: readonly AttemptImportRecord[],
    now: Date = new Date(),
  ): Promise<AttemptRecord[]> {
    const parsed = records.map((record) =>
      AttemptImportRecordSchema.parse(record),
    );
    const ids = new Set(parsed.map((record) => record.attempt_id));
    if (ids.size !== parsed.length) {
      throw new TypeError("Attempt ids must be unique within one import");
    }
    return this.persistBatch(accountId, parsed, now);
  }

  async saveServerMarked(
    accountId: string,
    input: ServerMarkedAttemptInput,
    now: Date = new Date(),
  ): Promise<AttemptRecord> {
    const submittedAt = toIsoString(now);
    const parsed = AttemptRecordSchema.parse({
      ...input,
      marking_mode: "server_marked",
      submitted_at: submittedAt,
      received_at: submittedAt,
      server_sequence: 1,
    });
    const [record] = await this.persistBatch(
      accountId,
      [
        {
          attempt_id: parsed.attempt_id,
          practice_id: parsed.practice_id,
          title: parsed.title,
          skill: parsed.skill,
          marking_mode: parsed.marking_mode,
          submitted_at: parsed.submitted_at,
          correct: parsed.correct,
          total: parsed.total,
          question_results: parsed.question_results,
        },
      ],
      now,
    );
    if (record === undefined) {
      throw new Error("D1 did not return the persisted server attempt");
    }
    return record;
  }

  async getSyncSequence(accountIdInput: string): Promise<number> {
    const accountId = validateAccountId(accountIdInput);
    const row = await this.db
      .prepare(
        `SELECT COALESCE(MAX(server_sequence), 0) AS sync_sequence
         FROM learner_attempts
         WHERE account_id = ?`,
      )
      .bind(accountId)
      .first<{ sync_sequence: number }>();
    return row?.sync_sequence ?? 0;
  }

  async list(
    accountIdInput: string,
    after: number,
    limit: number,
  ): Promise<AttemptListPage> {
    const accountId = validateAccountId(accountIdInput);
    if (!Number.isSafeInteger(after) || after < 0) {
      throw new TypeError("after must be a nonnegative safe integer");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new TypeError("limit must be an integer from 1 to 100");
    }

    const result = await this.db
      .prepare(
        `SELECT attempt_id, practice_id, title, skill, marking_mode,
                submitted_at, received_at, server_sequence, correct_count,
                total_count, question_results_json, content_hash
         FROM learner_attempts
         WHERE account_id = ? AND server_sequence > ?
         ORDER BY server_sequence
         LIMIT ?`,
      )
      .bind(accountId, after, limit + 1)
      .all<AttemptRow>();
    const hasMore = result.results.length > limit;
    const records = result.results.slice(0, limit).map(toAttemptRecord);
    return {
      records,
      nextAfter: records.at(-1)?.server_sequence ?? after,
      hasMore,
      syncSequence: await this.getSyncSequence(accountId),
    };
  }

  async listLatest(
    accountIdInput: string,
    limit: number,
  ): Promise<AttemptLatestWindow> {
    const accountId = validateAccountId(accountIdInput);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1_000) {
      throw new TypeError("limit must be an integer from 1 to 1000");
    }

    const result = await this.db
      .prepare(
        `SELECT attempt_id, practice_id, title, skill, marking_mode,
                submitted_at, received_at, server_sequence, correct_count,
                total_count, question_results_json, content_hash
         FROM learner_attempts
         WHERE account_id = ?
         ORDER BY server_sequence DESC
         LIMIT ?`,
      )
      .bind(accountId, limit + 1)
      .all<AttemptRow>();
    const truncated = result.results.length > limit;

    return {
      records: result.results.slice(0, limit).map(toAttemptRecord),
      truncated,
      // The first row is the account's maximum sequence in the same query,
      // keeping the cursor consistent with the returned window.
      syncSequence: result.results[0]?.server_sequence ?? 0,
    };
  }
}
