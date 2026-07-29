import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import type { AttemptRecord } from "../../src/shared/attempts";
import type { ErrorResponse } from "../../src/shared/contracts";
import type { PracticeSetSummary } from "../../src/shared/practice";
import { analyzeProgress } from "../../src/worker/progress/analyze";
import { env } from "cloudflare:workers";

interface ProgressTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as ProgressTestEnv;
const ORIGIN = "http://localhost:5173";
const ACCESS_PHRASE = "test-access-phrase";

const practiceSet: PracticeSetSummary = {
  set_id: "original-reading-pocket-wetlands-v1",
  revision: 1,
  slug: "cooling-the-block",
  title: "Cooling the Block",
  description: "Original reading diagnostic",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 12,
  task_types: [
    "multiple_choice",
    "true_false_not_given",
    "sentence_completion",
  ],
};

function attempt(
  overrides: Partial<AttemptRecord> = {},
): AttemptRecord {
  return {
    attempt_id: "attempt-01",
    practice_id: practiceSet.set_id,
    title: practiceSet.title,
    skill: "reading",
    marking_mode: "server_marked",
    submitted_at: "2026-07-29T08:00:00.000Z",
    received_at: "2026-07-29T08:00:01.000Z",
    server_sequence: 1,
    correct: 0,
    total: 2,
    question_results: [
      {
        question_id: "q01",
        task_type: "true_false_not_given",
        correct: false,
      },
      {
        question_id: "q02",
        task_type: "true_false_not_given",
        correct: false,
      },
    ],
    ...overrides,
  };
}

async function login(): Promise<string> {
  const response = await SELF.fetch(`${ORIGIN}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      "CF-Connecting-IP": "203.0.113.199",
    },
    body: JSON.stringify({ access_phrase: ACCESS_PHRASE }),
  });
  expect(response.status).toBe(204);
  return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM learner_attempts"),
    testEnv.DB.prepare("DELETE FROM authenticated_rate_limits"),
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

describe("progress analysis", () => {
  it("uses a diagnostic when there is no attempt evidence", () => {
    const result = analyzeProgress([], [practiceSet], 0);
    expect(result.summary.attempt_count).toBe(0);
    expect(result.coach.conclusion).toContain("还没有足够证据");
    expect(result.coach.evidence).toEqual([]);
    expect(result.coach.next_session?.practice_id).toBe(practiceSet.set_id);
  });

  it("does not name a weakness from one error", () => {
    const oneError = attempt({
      correct: 1,
      question_results: [
        {
          question_id: "q01",
          task_type: "true_false_not_given",
          correct: false,
        },
        {
          question_id: "q02",
          task_type: "true_false_not_given",
          correct: true,
        },
      ],
    });
    const result = analyzeProgress([oneError], [practiceSet], 1);
    expect(result.coach.conclusion).toContain("证据还不足");
  });

  it("does not turn unanswered items into task-type weakness evidence", () => {
    const partial = attempt({
      correct: 1,
      total: 3,
      question_results: [
        {
          question_id: "q01",
          task_type: "multiple_choice",
          correct: true,
        },
        { question_id: "q02", task_type: null, correct: false },
        { question_id: "q03", task_type: null, correct: false },
      ],
    });
    const result = analyzeProgress([partial], [practiceSet], 1);
    expect(result.coach.conclusion).toContain("证据还不足");
    expect(result.coach.conclusion).not.toContain(
      "TRUE / FALSE / NOT GIVEN",
    );
  });

  it("names a repeated trusted error and cites exact attempts", () => {
    const result = analyzeProgress([attempt()], [practiceSet], 1);
    expect(result.coach.conclusion).toContain("TRUE / FALSE / NOT GIVEN");
    expect(result.coach.evidence).toHaveLength(2);
    expect(result.coach.evidence[0]).toContain("attempt-01");
    expect(result.coach.priorities.length).toBeLessThanOrEqual(3);
    expect(result.coach.next_session?.practice_id).toBe(practiceSet.set_id);
  });

  it("keeps legacy and self-marked records out of weakness claims", () => {
    const result = analyzeProgress(
      [
        attempt({ marking_mode: "legacy_device" }),
        attempt({
          attempt_id: "attempt-02",
          marking_mode: "self_marked",
          server_sequence: 2,
        }),
      ],
      [practiceSet],
      2,
    );
    expect(result.summary.attempt_count).toBe(2);
    expect(result.coach.conclusion).toContain("证据还不足");
  });
});

describe("GET /api/v1/progress", () => {
  it("requires a session and returns private no-store progress", async () => {
    const anonymous = await SELF.fetch(`${ORIGIN}/api/v1/progress`);
    expect(anonymous.status).toBe(401);
    expect((await anonymous.json<ErrorResponse>()).error.code).toBe(
      "authentication_required",
    );

    const cookie = await login();
    const response = await SELF.fetch(`${ORIGIN}/api/v1/progress`, {
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json<{
      schema_version: string;
      coach: { next_session: { practice_id: string } | null };
    }>();
    expect(body.schema_version).toBe("progress.v1");
    expect(body.coach.next_session?.practice_id).toMatch(
      /^original-reading-/u,
    );
  });

  it("analyzes the latest 1000 attempts and explicitly marks older history as truncated", async () => {
    const cookie = await login();
    await testEnv.DB.prepare(
      `WITH digits(digit) AS (
         VALUES (0), (1), (2), (3), (4), (5), (6), (7), (8), (9)
       ), sequence(value) AS (
         SELECT ones.digit
                + tens.digit * 10
                + hundreds.digit * 100
                + thousands.digit * 1000
                + 1
         FROM digits AS ones
         CROSS JOIN digits AS tens
         CROSS JOIN digits AS hundreds
         CROSS JOIN digits AS thousands
         WHERE ones.digit
               + tens.digit * 10
               + hundreds.digit * 100
               + thousands.digit * 1000 < 1001
       )
       INSERT INTO learner_attempts (
         account_id, attempt_id, practice_id, title, skill, marking_mode,
         submitted_at, received_at, server_sequence, correct_count,
         total_count, question_results_json, content_hash
       )
       SELECT 'primary',
              printf('bulk-%04d', value),
              'original-reading-pocket-wetlands-v1',
              printf('Bulk %04d', value),
              'reading',
              'legacy_device',
              '2026-07-29T08:00:00.000Z',
              '2026-07-29T08:00:01.000Z',
              value,
              CASE WHEN value = 1001 THEN 1 ELSE 0 END,
              1,
              CASE WHEN value = 1001
                THEN '[{"question_id":"q1","task_type":"multiple_choice","correct":true}]'
                ELSE '[{"question_id":"q1","task_type":"multiple_choice","correct":false}]'
              END,
              ?
       FROM sequence`,
    )
      .bind("0".repeat(64))
      .run();

    const response = await SELF.fetch(`${ORIGIN}/api/v1/progress`, {
      headers: { Cookie: cookie },
    });
    const body = await response.json<{
      summary: { attempt_count: number; correct: number };
      recent_attempts: AttemptRecord[];
      sync_sequence: number;
      history_truncated: boolean;
    }>();

    expect(response.status).toBe(200);
    expect(body.history_truncated).toBe(true);
    expect(body.summary).toMatchObject({ attempt_count: 1_000, correct: 1 });
    expect(body.sync_sequence).toBe(1_001);
    expect(body.recent_attempts[0]?.attempt_id).toBe("bulk-1001");
    expect(body.recent_attempts.some((record) => record.attempt_id === "bulk-0001"))
      .toBe(false);
  });
});
