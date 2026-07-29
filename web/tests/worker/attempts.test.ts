import { env } from "cloudflare:workers";
import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import {
  AttemptConflictResponseSchema,
  AttemptImportRequestSchema,
  type AttemptImportRecord,
  type AttemptImportResponse,
  type AttemptListResponse,
} from "../../src/shared/attempts";
import type { ErrorResponse } from "../../src/shared/contracts";
import { verifyCloudReadToken } from "../../src/worker/auth/private-read";
import { SessionRepository } from "../../src/worker/db/session-repository";

interface AttemptsTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as AttemptsTestEnv;
const ORIGIN = "http://localhost:5173";
const ACCESS_PHRASE = "test-access-phrase";
const ATTEMPTS_URL = `${ORIGIN}/api/v1/attempts`;
const IMPORT_URL = `${ATTEMPTS_URL}/import`;
const CLOUD_READ_TOKEN = "test-cloud-read-token";

const baseRecord: AttemptImportRecord = {
  attempt_id: "device-attempt-001",
  practice_id: "original-reading-pocket-wetlands-v1",
  title: "Pocket wetlands",
  skill: "reading",
  marking_mode: "legacy_device",
  submitted_at: "2026-07-29T08:00:00.000Z",
  correct: 1,
  total: 2,
  question_results: [
    {
      question_id: "original-reading-pocket-wetlands-v1-q01",
      task_type: null,
      correct: true,
    },
    {
      question_id: "original-reading-pocket-wetlands-v1-q02",
      task_type: null,
      correct: false,
    },
  ],
};

async function login(): Promise<string> {
  const response = await SELF.fetch(`${ORIGIN}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      "CF-Connecting-IP": "203.0.113.104",
    },
    body: JSON.stringify({ access_phrase: ACCESS_PHRASE }),
  });
  expect(response.status).toBe(204);
  return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
}

function importRequest(
  body: unknown,
  cookie?: string,
  origin: string | null = ORIGIN,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie !== undefined) {
    headers.set("Cookie", cookie);
  }
  if (origin !== null) {
    headers.set("Origin", origin);
  }
  return new Request(IMPORT_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function listRequest(
  search = "",
  cookie?: string,
  origin: string | null = null,
): Request {
  const headers = new Headers();
  if (cookie !== undefined) {
    headers.set("Cookie", cookie);
  }
  if (origin !== null) {
    headers.set("Origin", origin);
  }
  return new Request(`${ATTEMPTS_URL}${search}`, { headers });
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM learner_attempts"),
    testEnv.DB.prepare("DELETE FROM authenticated_rate_limits"),
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

describe("stable account and attempt schema", () => {
  it("assigns every new session to the stable primary account", async () => {
    const firstCookie = await login();
    const secondCookie = await login();
    expect(firstCookie).not.toBe(secondCookie);

    const rows = await testEnv.DB.prepare(
      "SELECT token_hash, account_id FROM sessions ORDER BY created_at, token_hash",
    ).all<{ token_hash: string; account_id: string }>();
    expect(rows.results).toHaveLength(2);
    expect(rows.results.map((row) => row.account_id)).toEqual([
      "primary",
      "primary",
    ]);

    const repository = new SessionRepository(testEnv.DB);
    for (const row of rows.results) {
      await expect(repository.findValid(row.token_hash)).resolves.toMatchObject({
        accountId: "primary",
      });
    }
  });

  it("installs the append-only learner_attempts migration", async () => {
    const table = await testEnv.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'learner_attempts'",
    ).first<{ sql: string }>();
    expect(table?.sql).toContain("PRIMARY KEY (account_id, attempt_id)");
    expect(table?.sql).toContain("server_sequence");
    expect(table?.sql).toContain("question_results_json");
    expect(table?.sql).toContain("content_hash");
  });

  it("rejects inconsistent counts, blank ids, server provenance, and oversized batches", () => {
    expect(
      AttemptImportRequestSchema.safeParse({
        records: [{ ...baseRecord, correct: 2 }],
      }).success,
    ).toBe(false);
    expect(
      AttemptImportRequestSchema.safeParse({
        records: [{ ...baseRecord, attempt_id: "   " }],
      }).success,
    ).toBe(false);
    expect(
      AttemptImportRequestSchema.safeParse({
        records: [{ ...baseRecord, marking_mode: "server_marked" }],
      }).success,
    ).toBe(false);
    expect(
      AttemptImportRequestSchema.safeParse({
        records: Array.from({ length: 26 }, (_value, index) => ({
          ...baseRecord,
          attempt_id: `attempt-${index}`,
        })),
      }).success,
    ).toBe(false);
  });

  it("fails closed when the cloud read-token hash is absent or malformed", async () => {
    await expect(
      verifyCloudReadToken(`Bearer ${CLOUD_READ_TOKEN}`, undefined),
    ).resolves.toBe(false);
    await expect(
      verifyCloudReadToken(`Bearer ${CLOUD_READ_TOKEN}`, "not-a-digest"),
    ).resolves.toBe(false);
  });
});

describe("private attempt API", () => {
  it("requires authentication for reads and writes", async () => {
    const read = await SELF.fetch(listRequest());
    expect(read.status).toBe(401);
    expect((await read.json<ErrorResponse>()).error.code).toBe(
      "authentication_required",
    );
    expect(read.headers.get("cache-control")).toBe("no-store");

    const write = await SELF.fetch(importRequest({ records: [baseRecord] }));
    expect(write.status).toBe(401);
    expect((await write.json<ErrorResponse>()).error.code).toBe(
      "authentication_required",
    );
    expect(write.headers.get("cache-control")).toBe("no-store");
  });

  it("accepts the configured read-only bearer token without exposing it", async () => {
    const cookie = await login();
    const imported = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie),
    );
    expect(imported.status).toBe(200);

    const response = await SELF.fetch(
      new Request(ATTEMPTS_URL, {
        headers: { Authorization: `Bearer ${CLOUD_READ_TOKEN}` },
      }),
    );
    const rawBody = await response.text();
    const body = JSON.parse(rawBody) as AttemptListResponse;
    expect(response.status).toBe(200);
    expect(body.records.map((record) => record.attempt_id)).toEqual([
      baseRecord.attempt_id,
    ]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(rawBody).not.toContain(CLOUD_READ_TOKEN);
  });

  it("rejects an invalid bearer token generically and never echoes it", async () => {
    const invalidToken = "invalid-private-token";
    const response = await SELF.fetch(
      new Request(ATTEMPTS_URL, {
        headers: { Authorization: `Bearer ${invalidToken}` },
      }),
    );
    const rawBody = await response.text();
    expect(response.status).toBe(401);
    expect((JSON.parse(rawBody) as ErrorResponse).error.code).toBe(
      "authentication_required",
    );
    expect(rawBody).not.toContain(invalidToken);
  });

  it("rejects cross-origin imports", async () => {
    const cookie = await login();
    const response = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie, "https://example.test"),
    );
    expect(response.status).toBe(403);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "invalid_origin",
    );
  });

  it("rejects unknown fields and batches over 25 records", async () => {
    const cookie = await login();
    const unknown = await SELF.fetch(
      importRequest(
        { records: [{ ...baseRecord, answers: { secret: "never store" } }] },
        cookie,
      ),
    );
    expect(unknown.status).toBe(400);
    expect((await unknown.json<ErrorResponse>()).error.code).toBe(
      "invalid_attempt_import",
    );

    const oversized = await SELF.fetch(
      importRequest(
        {
          records: Array.from({ length: 26 }, (_value, index) => ({
            ...baseRecord,
            attempt_id: `attempt-${index}`,
          })),
        },
        cookie,
      ),
    );
    expect(oversized.status).toBe(400);
    expect((await oversized.json<ErrorResponse>()).error.code).toBe(
      "invalid_attempt_import",
    );
  });

  it("rejects an import body larger than 128 KiB", async () => {
    const cookie = await login();
    const response = await SELF.fetch(
      new Request(IMPORT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: ORIGIN,
        },
        body: JSON.stringify({
          records: [],
          padding: "x".repeat(129 * 1024),
        }),
      }),
    );
    expect(response.status).toBe(413);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "payload_too_large",
    );
  });

  it("enforces the authenticated import rate limit", async () => {
    const cookie = await login();
    const session = await testEnv.DB.prepare(
      "SELECT token_hash FROM sessions LIMIT 1",
    ).first<{ token_hash: string }>();
    expect(session).not.toBeNull();
    await testEnv.DB.prepare(
      `INSERT INTO authenticated_rate_limits (
         subject_hash, scope, window_started_at, request_count
       ) VALUES (?, 'attempt_import', ?, 30)`,
    )
      .bind(session?.token_hash, new Date().toISOString())
      .run();

    const response = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toMatch(/^\d+$/u);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "attempt_import_rate_limited",
    );
  });

  it("treats identical content as an idempotent retry", async () => {
    const cookie = await login();
    const first = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie),
    );
    const firstBody = await first.json<AttemptImportResponse>();
    expect(first.status).toBe(200);
    expect(firstBody.records).toHaveLength(1);
    expect(firstBody.records[0]).toMatchObject(baseRecord);
    expect(firstBody.records[0]?.server_sequence).toBeGreaterThan(0);
    expect(first.headers.get("cache-control")).toBe("no-store");

    const retry = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie),
    );
    const retryBody = await retry.json<AttemptImportResponse>();
    expect(retry.status).toBe(200);
    expect(retryBody.records).toEqual(firstBody.records);

    const count = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM learner_attempts",
    ).first<{ count: number }>();
    expect(count?.count).toBe(1);
  });

  it("imports the full supported 25-record batch without exhausting D1 concurrency", async () => {
    const cookie = await login();
    const records = Array.from({ length: 25 }, (_value, index) => ({
      ...baseRecord,
      attempt_id: `batch-${String(index + 1).padStart(2, "0")}`,
    }));

    const response = await SELF.fetch(
      importRequest({ records }, cookie),
    );
    const body = await response.json<AttemptImportResponse>();

    expect(response.status).toBe(200);
    expect(body.records).toHaveLength(25);
    expect(body.records.map((record) => record.attempt_id)).toEqual(
      records.map((record) => record.attempt_id),
    );
    const count = await testEnv.DB.prepare(
      "SELECT COUNT(*) AS count FROM learner_attempts",
    ).first<{ count: number }>();
    expect(count?.count).toBe(25);
  });

  it("returns a stable conflict when one attempt id is reused with different content", async () => {
    const cookie = await login();
    const first = await SELF.fetch(
      importRequest({ records: [baseRecord] }, cookie),
    );
    expect(first.status).toBe(200);

    const changed: AttemptImportRecord = {
      ...baseRecord,
      correct: 2,
      question_results: baseRecord.question_results.map((result) => ({
        ...result,
        correct: true,
      })),
    };
    const conflict = await SELF.fetch(
      importRequest({ records: [changed] }, cookie),
    );
    expect(conflict.status).toBe(409);
    const conflictBody = await conflict.json<ErrorResponse>();
    expect(AttemptConflictResponseSchema.safeParse(conflictBody).success).toBe(
      true,
    );
    expect(conflictBody).toEqual({
      error: {
        code: "attempt_id_conflict",
        message: "Attempt id already belongs to different content.",
        fields: { attempt_id: baseRecord.attempt_id },
      },
    });
  });

  it("paginates in server receipt order across renewed sessions", async () => {
    const firstCookie = await login();
    for (let index = 1; index <= 3; index += 1) {
      const response = await SELF.fetch(
        importRequest(
          {
            records: [
              {
                ...baseRecord,
                attempt_id: `ordered-${index}`,
                submitted_at: `2026-07-2${index}T08:00:00.000Z`,
              },
            ],
          },
          firstCookie,
        ),
      );
      expect(response.status).toBe(200);
    }

    const secondCookie = await login();
    const firstPage = await SELF.fetch(
      listRequest("?after=0&limit=2", secondCookie),
    );
    const firstBody = await firstPage.json<AttemptListResponse>();
    expect(firstPage.status).toBe(200);
    expect(firstPage.headers.get("cache-control")).toBe("no-store");
    expect(firstBody.records.map((record) => record.attempt_id)).toEqual([
      "ordered-1",
      "ordered-2",
    ]);
    expect(firstBody.has_more).toBe(true);
    expect(firstBody.next_after).toBe(
      firstBody.records[1]?.server_sequence,
    );

    const secondPage = await SELF.fetch(
      listRequest(`?after=${firstBody.next_after}&limit=2`, secondCookie),
    );
    const secondBody = await secondPage.json<AttemptListResponse>();
    expect(secondPage.status).toBe(200);
    expect(secondBody.records.map((record) => record.attempt_id)).toEqual([
      "ordered-3",
    ]);
    expect(secondBody.has_more).toBe(false);
    expect(secondBody.sync_sequence).toBe(firstBody.sync_sequence);
  });

  it.each(["?after=-1", "?after=1.5", "?limit=0", "?limit=101", "?extra=1"])(
    "rejects invalid pagination query %s",
    async (search) => {
      const cookie = await login();
      const response = await SELF.fetch(listRequest(search, cookie));
      expect(response.status).toBe(400);
      expect((await response.json<ErrorResponse>()).error.code).toBe(
        "invalid_query",
      );
    },
  );
});
