import { env } from "cloudflare:workers";
import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import type { ErrorResponse } from "../../src/shared/contracts";
import type {
  PracticeSetListResponse,
  PracticeSetResponse,
  PracticeSubmissionResponse,
  SubmitPracticeRequest,
} from "../../src/shared/practice";

interface PracticeTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as PracticeTestEnv;
const ORIGIN = "http://localhost:5173";
const SET_ID = "original-reading-pocket-wetlands-v1";
const ACCESS_PHRASE = "test-access-phrase";

const correctAnswers: SubmitPracticeRequest = {
  answers: [
    { question_id: `${SET_ID}-q01`, response: "B" },
    { question_id: `${SET_ID}-q02`, response: "C" },
    { question_id: `${SET_ID}-q03`, response: "A" },
    { question_id: `${SET_ID}-q04`, response: "D" },
    { question_id: `${SET_ID}-q05`, response: "FALSE" },
    { question_id: `${SET_ID}-q06`, response: "FALSE" },
    { question_id: `${SET_ID}-q07`, response: "notgiven" },
    { question_id: `${SET_ID}-q08`, response: "FALSE" },
    { question_id: `${SET_ID}-q09`, response: "TRUE" },
    { question_id: `${SET_ID}-q10`, response: "  Infrared Sensors. " },
    { question_id: `${SET_ID}-q11`, response: "soil compaction" },
    { question_id: `${SET_ID}-q12`, response: "leaf litter" },
  ],
};

interface PracticeFixture {
  setId: string;
  correctAnswers: SubmitPracticeRequest;
  minimumPassageWords?: number;
}

const practiceFixtures: PracticeFixture[] = [
  { setId: SET_ID, correctAnswers },
  {
    setId: "original-reading-adaptive-lighting-v1",
    minimumPassageWords: 700,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-adaptive-lighting-v1-q01", response: "c" },
        { question_id: "original-reading-adaptive-lighting-v1-q02", response: "a" },
        { question_id: "original-reading-adaptive-lighting-v1-q03", response: "b" },
        { question_id: "original-reading-adaptive-lighting-v1-q04", response: "d" },
        { question_id: "original-reading-adaptive-lighting-v1-q05", response: "false" },
        { question_id: "original-reading-adaptive-lighting-v1-q06", response: "true" },
        { question_id: "original-reading-adaptive-lighting-v1-q07", response: "false" },
        { question_id: "original-reading-adaptive-lighting-v1-q08", response: "not-given" },
        { question_id: "original-reading-adaptive-lighting-v1-q09", response: "false" },
        { question_id: "original-reading-adaptive-lighting-v1-q10", response: "Successive Detections." },
        { question_id: "original-reading-adaptive-lighting-v1-q11", response: "LIGHT ISLANDS" },
        { question_id: "original-reading-adaptive-lighting-v1-q12", response: "Resident Experience" },
      ],
    },
  },
  {
    setId: "original-reading-scent-archives-v1",
    minimumPassageWords: 700,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-scent-archives-v1-q01", response: "b" },
        { question_id: "original-reading-scent-archives-v1-q02", response: "c" },
        { question_id: "original-reading-scent-archives-v1-q03", response: "a" },
        { question_id: "original-reading-scent-archives-v1-q04", response: "d" },
        { question_id: "original-reading-scent-archives-v1-q05", response: "false" },
        { question_id: "original-reading-scent-archives-v1-q06", response: "true" },
        { question_id: "original-reading-scent-archives-v1-q07", response: "false" },
        { question_id: "original-reading-scent-archives-v1-q08", response: "not given" },
        { question_id: "original-reading-scent-archives-v1-q09", response: "false" },
        { question_id: "original-reading-scent-archives-v1-q10", response: "Chromatographic Peaks." },
        { question_id: "original-reading-scent-archives-v1-q11", response: "HAZARDOUS COMPOUNDS" },
        { question_id: "original-reading-scent-archives-v1-q12", response: "New Version" },
      ],
    },
  },
  {
    setId: "original-reading-river-memory-v1",
    minimumPassageWords: 700,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-river-memory-v1-q01", response: "b" },
        { question_id: "original-reading-river-memory-v1-q02", response: "d" },
        { question_id: "original-reading-river-memory-v1-q03", response: "a" },
        { question_id: "original-reading-river-memory-v1-q04", response: "c" },
        { question_id: "original-reading-river-memory-v1-q05", response: "false" },
        { question_id: "original-reading-river-memory-v1-q06", response: "true" },
        { question_id: "original-reading-river-memory-v1-q07", response: "false" },
        { question_id: "original-reading-river-memory-v1-q08", response: "false" },
        { question_id: "original-reading-river-memory-v1-q09", response: "notgiven" },
        { question_id: "original-reading-river-memory-v1-q10", response: "Clay Particles." },
        { question_id: "original-reading-river-memory-v1-q11", response: "WORKING HYPOTHESIS" },
        { question_id: "original-reading-river-memory-v1-q12", response: "Modern Baseline" },
      ],
    },
  },
  {
    setId: "original-reading-vertical-farms-v1",
    minimumPassageWords: 550,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-vertical-farms-v1-q01", response: "b" },
        { question_id: "original-reading-vertical-farms-v1-q02", response: "c" },
        { question_id: "original-reading-vertical-farms-v1-q03", response: "a" },
        { question_id: "original-reading-vertical-farms-v1-q04", response: "b" },
        { question_id: "original-reading-vertical-farms-v1-q05", response: "true" },
        { question_id: "original-reading-vertical-farms-v1-q06", response: "false" },
        { question_id: "original-reading-vertical-farms-v1-q07", response: "false" },
        { question_id: "original-reading-vertical-farms-v1-q08", response: "false" },
        { question_id: "original-reading-vertical-farms-v1-q09", response: "not given" },
        { question_id: "original-reading-vertical-farms-v1-q10", response: "Restaurants" },
        { question_id: "original-reading-vertical-farms-v1-q11", response: "Humidity" },
        { question_id: "original-reading-vertical-farms-v1-q12", response: "instrument" },
      ],
    },
  },
  {
    setId: "original-reading-ancient-pigments-v1",
    minimumPassageWords: 550,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-ancient-pigments-v1-q01", response: "a" },
        { question_id: "original-reading-ancient-pigments-v1-q02", response: "b" },
        { question_id: "original-reading-ancient-pigments-v1-q03", response: "a" },
        { question_id: "original-reading-ancient-pigments-v1-q04", response: "a" },
        { question_id: "original-reading-ancient-pigments-v1-q05", response: "true" },
        { question_id: "original-reading-ancient-pigments-v1-q06", response: "false" },
        { question_id: "original-reading-ancient-pigments-v1-q07", response: "true" },
        { question_id: "original-reading-ancient-pigments-v1-q08", response: "false" },
        { question_id: "original-reading-ancient-pigments-v1-q09", response: "notgiven" },
        { question_id: "original-reading-ancient-pigments-v1-q10", response: "infrared" },
        { question_id: "original-reading-ancient-pigments-v1-q11", response: "overhanging" },
        { question_id: "original-reading-ancient-pigments-v1-q12", response: "evidence" },
      ],
    },
  },
  {
    setId: "original-reading-quiet-libraries-v1",
    minimumPassageWords: 550,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-quiet-libraries-v1-q01", response: "a" },
        { question_id: "original-reading-quiet-libraries-v1-q02", response: "a" },
        { question_id: "original-reading-quiet-libraries-v1-q03", response: "a" },
        { question_id: "original-reading-quiet-libraries-v1-q04", response: "a" },
        { question_id: "original-reading-quiet-libraries-v1-q05", response: "true" },
        { question_id: "original-reading-quiet-libraries-v1-q06", response: "false" },
        { question_id: "original-reading-quiet-libraries-v1-q07", response: "true" },
        { question_id: "original-reading-quiet-libraries-v1-q08", response: "false" },
        { question_id: "original-reading-quiet-libraries-v1-q09", response: "false" },
        { question_id: "original-reading-quiet-libraries-v1-q10", response: "calls" },
        { question_id: "original-reading-quiet-libraries-v1-q11", response: "study" },
        { question_id: "original-reading-quiet-libraries-v1-q12", response: "differences" },
      ],
    },
  },
  {
    setId: "original-reading-coastal-drones-v1",
    minimumPassageWords: 550,
    correctAnswers: {
      answers: [
        { question_id: "original-reading-coastal-drones-v1-q01", response: "b" },
        { question_id: "original-reading-coastal-drones-v1-q02", response: "a" },
        { question_id: "original-reading-coastal-drones-v1-q03", response: "a" },
        { question_id: "original-reading-coastal-drones-v1-q04", response: "a" },
        { question_id: "original-reading-coastal-drones-v1-q05", response: "true" },
        { question_id: "original-reading-coastal-drones-v1-q06", response: "false" },
        { question_id: "original-reading-coastal-drones-v1-q07", response: "true" },
        { question_id: "original-reading-coastal-drones-v1-q08", response: "false" },
        { question_id: "original-reading-coastal-drones-v1-q09", response: "not given" },
        { question_id: "original-reading-coastal-drones-v1-q10", response: "surface" },
        { question_id: "original-reading-coastal-drones-v1-q11", response: "removed" },
        { question_id: "original-reading-coastal-drones-v1-q12", response: "uncertainty" },
      ],
    },
  },
];

const addedPracticeFixtures = practiceFixtures.filter(
  (fixture) => fixture.minimumPassageWords !== undefined,
);

function collectKeys(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectKeys);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, entry]) => [
    key,
    ...collectKeys(entry),
  ]);
}

function countWords(value: string): number {
  return value.match(/\b[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*\b/gu)?.length ?? 0;
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

async function login(): Promise<string> {
  const response = await SELF.fetch(`${ORIGIN}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      "CF-Connecting-IP": "203.0.113.88",
    },
    body: JSON.stringify({ access_phrase: ACCESS_PHRASE }),
  });
  expect(response.status).toBe(204);
  return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
}

function submissionRequest(
  body: BodyInit,
  cookie?: string,
  origin: string | null = ORIGIN,
  contentType = "application/json",
): Request {
  return submissionRequestFor(SET_ID, body, cookie, origin, contentType);
}

function submissionRequestFor(
  setId: string,
  body: BodyInit,
  cookie?: string,
  origin: string | null = ORIGIN,
  contentType = "application/json",
): Request {
  const headers = new Headers({ "Content-Type": contentType });
  if (cookie !== undefined) {
    headers.set("Cookie", cookie);
  }
  if (origin !== null) {
    headers.set("Origin", origin);
  }
  return new Request(
    `${ORIGIN}/api/v1/practice/sets/${setId}/submit`,
    { method: "POST", headers, body },
  );
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM learner_attempts"),
    testEnv.DB.prepare("DELETE FROM authenticated_rate_limits"),
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
  ]);
});

describe("original practice bank", () => {
  it("lists eight clearly labelled original Academic Reading sets", async () => {
    const response = await SELF.fetch(`${ORIGIN}/api/v1/practice/sets`);
    const body = await response.json<PracticeSetListResponse>();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=86400",
    );
    expect(body.schema_version).toBe("practice-set-list.v1");
    expect(body.sets).toHaveLength(practiceFixtures.length);
    expect(new Set(body.sets.map((set) => set.set_id))).toEqual(
      new Set(practiceFixtures.map((fixture) => fixture.setId)),
    );
    for (const set of body.sets) {
      expect(set).toMatchObject({
        exam_variant: "academic",
        skill: "reading",
        source_class: "synthetic",
        public_label: "ORIGINAL PRACTICE",
        question_count: 12,
      });
    }
  });

  it.each(practiceFixtures)(
    "returns $setId without pre-submit answer material",
    async ({ setId, minimumPassageWords }) => {
      const response = await SELF.fetch(
        `${ORIGIN}/api/v1/practice/sets/${setId}`,
      );
      const raw = await response.text();
      const body = JSON.parse(raw) as PracticeSetResponse;
      const keys = new Set(collectKeys(body));

      expect(response.status).toBe(200);
      expect(body.set.questions).toHaveLength(12);
      expect(new Set(body.set.questions.map((item) => item.task_type))).toEqual(
        new Set([
          "multiple_choice",
          "true_false_not_given",
          "sentence_completion",
        ]),
      );
      expect(body.set.passage.sections).toHaveLength(6);
      if (minimumPassageWords !== undefined) {
        const passageWords = countWords(
          body.set.passage.sections.map((section) => section.text).join(" "),
        );
        expect(passageWords).toBeGreaterThanOrEqual(minimumPassageWords);
        expect(passageWords).toBeLessThanOrEqual(950);
      }
      for (const forbidden of [
        "answer_key_json",
        "accepted",
        "expected_answers",
        "explanation",
        "evidence",
        "is_correct",
      ]) {
        expect(keys.has(forbidden)).toBe(false);
      }
    },
  );

  it("keeps every added set structurally valid and singly keyed in D1", async () => {
    for (const fixture of addedPracticeFixtures) {
      const set = await testEnv.DB.prepare(
        `SELECT set_id, source_class, public_label, instructions,
                task_types_json, passage_json
         FROM practice_sets
         WHERE set_id = ?`,
      )
        .bind(fixture.setId)
        .first<{
          set_id: string;
          source_class: string;
          public_label: string;
          instructions: string;
          task_types_json: string;
          passage_json: string;
        }>();
      expect(set).not.toBeNull();
      expect(set).toMatchObject({
        set_id: fixture.setId,
        source_class: "synthetic",
        public_label: "ORIGINAL PRACTICE",
      });
      expect(set?.instructions).toContain("not an official IELTS paper");
      expect(set?.instructions).not.toMatch(
        /\b(?:official sample|official practice|official questions?|real test|real IELTS)\b/iu,
      );

      const taskTypes = JSON.parse(set?.task_types_json ?? "null") as unknown;
      expect(taskTypes).toEqual([
        "multiple_choice",
        "true_false_not_given",
        "sentence_completion",
      ]);
      const passage = JSON.parse(set?.passage_json ?? "null") as {
        title: string;
        sections: Array<{ section_label: string; text: string }>;
      };
      expect(passage.sections.map((section) => section.section_label)).toEqual([
        "A",
        "B",
        "C",
        "D",
        "E",
        "F",
      ]);
      const passageText = passage.sections
        .map((section) => section.text)
        .join(" ");
      expect(countWords(passageText)).toBeGreaterThanOrEqual(
        fixture.minimumPassageWords ?? 550,
      );
      expect(countWords(passageText)).toBeLessThanOrEqual(950);

      const questionResult = await testEnv.DB.prepare(
        `SELECT position, task_type, question_type, prompt, options_json,
                answer_limit, answer_key_json, explanation, evidence
         FROM practice_questions
         WHERE set_id = ?
         ORDER BY position`,
      )
        .bind(fixture.setId)
        .all<{
          position: number;
          task_type: string;
          question_type: string;
          prompt: string;
          options_json: string;
          answer_limit: string | null;
          answer_key_json: string;
          explanation: string;
          evidence: string;
        }>();
      const questions = questionResult.results;
      expect(questions).toHaveLength(12);
      expect(questions.map((question) => question.position)).toEqual(
        Array.from({ length: 12 }, (_value, index) => index + 1),
      );
      expect(
        questions.filter((question) => question.task_type === "multiple_choice"),
      ).toHaveLength(4);
      expect(
        questions.filter(
          (question) => question.task_type === "true_false_not_given",
        ),
      ).toHaveLength(5);
      expect(
        questions.filter(
          (question) => question.task_type === "sentence_completion",
        ),
      ).toHaveLength(3);

      for (const question of questions) {
        const options = JSON.parse(question.options_json) as Array<{
          value: string;
          label: string;
        }>;
        const answerKey = JSON.parse(question.answer_key_json) as {
          accepted: string[];
          normalization: string;
        };
        expect(answerKey.accepted).toHaveLength(1);
        expect(answerKey.accepted[0]?.trim().length).toBeGreaterThan(0);
        expect(question.explanation.length).toBeGreaterThan(30);
        expect(question.evidence.length).toBeGreaterThan(20);
        expect(question.evidence).toMatch(/^(?:Section [A-F]|No section)/u);

        if (question.task_type === "multiple_choice") {
          expect(question.question_type).toBe("single_choice");
          expect(options.map((option) => option.value)).toEqual([
            "A",
            "B",
            "C",
            "D",
          ]);
          expect(
            options.some(
              (option) => option.value === answerKey.accepted[0],
            ),
          ).toBe(true);
          expect(answerKey.normalization).toBe("choice");
          expect(question.answer_limit).toBeNull();
        } else if (question.task_type === "true_false_not_given") {
          expect(question.question_type).toBe("true_false_not_given");
          expect(options.map((option) => option.value)).toEqual([
            "TRUE",
            "FALSE",
            "NOT GIVEN",
          ]);
          expect(["TRUE", "FALSE", "NOT GIVEN"]).toContain(
            answerKey.accepted[0],
          );
          expect(answerKey.normalization).toBe("tfng");
          expect(question.answer_limit).toBeNull();
        } else {
          expect(question.question_type).toBe("gap_fill");
          expect(options).toEqual([]);
          expect(answerKey.normalization).toBe("text");
          expect(question.answer_limit).toBe("NO MORE THAN TWO WORDS");
          expect(countWords(answerKey.accepted[0] ?? "")).toBeLessThanOrEqual(2);
          const answerOccurrences = passageText.match(
            new RegExp(
              `\\b${escapeRegularExpression(answerKey.accepted[0] ?? "")}\\b`,
              "giu",
            ),
          );
          expect(answerOccurrences?.length ?? 0).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it.each([
    ["missing", `${ORIGIN}/api/v1/practice/sets/not-a-real-set`],
    ["malformed", `${ORIGIN}/api/v1/practice/sets/INVALID_SET`],
  ])("returns a stable 404 for a %s set id", async (_label, url) => {
    const response = await SELF.fetch(url);
    expect(response.status).toBe(404);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "practice_set_not_found",
        message: "Practice set not found.",
      },
    });
  });

  it("keeps device history out of D1", async () => {
    const tables = await testEnv.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    ).all<{ name: string }>();
    const names = tables.results.map((row) => row.name);

    expect(names).not.toContain("learners");
    expect(names).not.toContain("practice_attempts");
    expect(names).not.toContain("practice_attempt_answers");
  });
});

describe("POST practice submission", () => {
  it("persists a trusted attempt idempotently before responding", async () => {
    const cookie = await login();
    const attemptId = "server-attempt-pocket-wetlands-001";
    const submission = { ...correctAnswers, attempt_id: attemptId };

    const first = await SELF.fetch(
      submissionRequest(JSON.stringify(submission), cookie),
    );
    const firstBody = await first.json<PracticeSubmissionResponse>();
    expect(first.status).toBe(200);
    expect(firstBody.attempt_id).toBe(attemptId);

    const retry = await SELF.fetch(
      submissionRequest(JSON.stringify(submission), cookie),
    );
    const retryBody = await retry.json<PracticeSubmissionResponse>();
    expect(retry.status).toBe(200);
    expect(retryBody.attempt_id).toBe(attemptId);
    expect(retryBody.submitted_at).toBe(firstBody.submitted_at);

    const rows = await testEnv.DB.prepare(
      `SELECT account_id, attempt_id, practice_id, marking_mode,
              correct_count, total_count, question_results_json
       FROM learner_attempts
       WHERE account_id = 'primary' AND attempt_id = ?`,
    )
      .bind(attemptId)
      .all<{
        account_id: string;
        attempt_id: string;
        practice_id: string;
        marking_mode: string;
        correct_count: number;
        total_count: number;
        question_results_json: string;
      }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toMatchObject({
      account_id: "primary",
      attempt_id: attemptId,
      practice_id: SET_ID,
      marking_mode: "server_marked",
      correct_count: 12,
      total_count: 12,
    });
    const questionResults = JSON.parse(
      rows.results[0]?.question_results_json ?? "[]",
    ) as Array<{ task_type: string | null; correct: boolean }>;
    expect(questionResults).toHaveLength(12);
    expect(questionResults.every((result) => result.task_type !== null)).toBe(
      true,
    );
  });

  it("requires an authenticated same-origin session", async () => {
    const response = await SELF.fetch(
      submissionRequest(JSON.stringify(correctAnswers)),
    );

    expect(response.status).toBe(401);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "authentication_required",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["missing", null],
    ["cross-origin", "https://example.test"],
  ])("rejects a %s mutation origin", async (_label, origin) => {
    const cookie = await login();
    const response = await SELF.fetch(
      submissionRequest(JSON.stringify(correctAnswers), cookie, origin),
    );

    expect(response.status).toBe(403);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "invalid_origin",
    );
  });

  it.each(practiceFixtures)(
    "marks all normalized answers for $setId",
    async ({ setId, correctAnswers: fixtureAnswers }) => {
      const cookie = await login();
      const response = await SELF.fetch(
        submissionRequestFor(
          setId,
          JSON.stringify(fixtureAnswers),
          cookie,
        ),
      );
      const body = await response.json<PracticeSubmissionResponse>();

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(body).toMatchObject({
        schema_version: "practice-submission.v1",
        set_id: setId,
        answered_count: 12,
        question_count: 12,
        correct_count: 12,
        accuracy_percent: 100,
      });
      expect(body.results).toHaveLength(12);
      expect(body.results.every((result) => result.is_correct)).toBe(true);
      expect(
        body.results.every((result) => result.expected_answers.length > 0),
      ).toBe(true);
      expect(
        body.results.every((result) => result.explanation.length > 0),
      ).toBe(true);
      expect(body.results.every((result) => result.evidence.length > 0)).toBe(
        true,
      );
    },
  );

  it.each(practiceFixtures)(
    "returns a complete zero-score review for an empty $setId submission",
    async ({ setId }) => {
      const cookie = await login();
      const response = await SELF.fetch(
        submissionRequestFor(
          setId,
          JSON.stringify({ answers: [] }),
          cookie,
        ),
      );
      const body = await response.json<PracticeSubmissionResponse>();

      expect(response.status).toBe(200);
      expect(body).toMatchObject({
        set_id: setId,
        answered_count: 0,
        question_count: 12,
        correct_count: 0,
        accuracy_percent: 0,
      });
      expect(body.results).toHaveLength(12);
      expect(
        body.results.every(
          (result) =>
            result.learner_response === null &&
            result.normalized_response === null &&
            !result.is_correct &&
            result.expected_answers.length > 0 &&
            result.explanation.length > 0 &&
            result.evidence.length > 0,
        ),
      ).toBe(true);
    },
  );

  it("treats omitted items as incorrect and still returns a complete review", async () => {
    const cookie = await login();
    const response = await SELF.fetch(
      submissionRequest(
        JSON.stringify({
          attempt_id: "partial-attempt-task-evidence-001",
          answers: [{ question_id: `${SET_ID}-q01`, response: "A" }],
        }),
        cookie,
      ),
    );
    const body = await response.json<PracticeSubmissionResponse>();

    expect(response.status).toBe(200);
    expect(body.answered_count).toBe(1);
    expect(body.correct_count).toBe(0);
    expect(body.accuracy_percent).toBe(0);
    expect(body.results).toHaveLength(12);
    expect(body.results[1]?.learner_response).toBeNull();
    expect(body.results[0]?.expected_answers).toEqual(["B"]);

    const stored = await testEnv.DB.prepare(
      `SELECT question_results_json
       FROM learner_attempts
       WHERE account_id = 'primary' AND attempt_id = ?`,
    )
      .bind("partial-attempt-task-evidence-001")
      .first<{ question_results_json: string }>();
    const compactResults = JSON.parse(
      stored?.question_results_json ?? "[]",
    ) as Array<{ task_type: string | null }>;
    expect(compactResults[0]?.task_type).toBe("multiple_choice");
    expect(compactResults.slice(1).every((result) => result.task_type === null)).toBe(
      true,
    );
  });

  it.each([
    [
      "unknown question",
      { answers: [{ question_id: "outside-set-q1", response: "B" }] },
      "question_not_in_set",
    ],
    [
      "duplicate question",
      {
        answers: [
          { question_id: `${SET_ID}-q01`, response: "B" },
          { question_id: `${SET_ID}-q01`, response: "A" },
        ],
      },
      "invalid_submission",
    ],
  ])("rejects %s", async (_label, body, code) => {
    const cookie = await login();
    const response = await SELF.fetch(
      submissionRequest(JSON.stringify(body), cookie),
    );

    expect(response.status).toBe(400);
    expect((await response.json<ErrorResponse>()).error.code).toBe(code);
  });

  it("rejects unsupported content types and invalid UTF-8", async () => {
    const cookie = await login();
    const wrongType = await SELF.fetch(
      submissionRequest("{}", cookie, ORIGIN, "text/plain"),
    );
    expect(wrongType.status).toBe(415);
    expect((await wrongType.json<ErrorResponse>()).error.code).toBe(
      "unsupported_media_type",
    );

    const invalidUtf8 = await SELF.fetch(
      submissionRequest(new Uint8Array([0xc3, 0x28]), cookie),
    );
    expect(invalidUtf8.status).toBe(400);
    expect((await invalidUtf8.json<ErrorResponse>()).error.code).toBe(
      "invalid_json",
    );
  });

  it("rejects a submission body larger than 32 KiB", async () => {
    const cookie = await login();
    const response = await SELF.fetch(
      submissionRequest(
        JSON.stringify({ answers: [], padding: "x".repeat(33 * 1024) }),
        cookie,
      ),
    );

    expect(response.status).toBe(413);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "payload_too_large",
    );
  });

  it("enforces a per-session submission limit", async () => {
    const cookie = await login();
    const session = await testEnv.DB.prepare(
      "SELECT token_hash FROM sessions LIMIT 1",
    ).first<{ token_hash: string }>();
    expect(session).not.toBeNull();
    await testEnv.DB.prepare(
      `INSERT INTO authenticated_rate_limits (
         subject_hash, scope, window_started_at, request_count
       ) VALUES (?, 'practice_submit', ?, 30)`,
    )
      .bind(session?.token_hash, new Date().toISOString())
      .run();

    const response = await SELF.fetch(
      submissionRequest(JSON.stringify(correctAnswers), cookie),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toMatch(/^\d+$/u);
    expect((await response.json<ErrorResponse>()).error.code).toBe(
      "submission_rate_limited",
    );
  });
});
