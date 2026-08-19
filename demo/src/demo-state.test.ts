import { describe, expect, it } from "vitest";

import {
  DEMO_STORAGE_KEY,
  loadDemoResult,
  normalizeAnswer,
  scoreDemoAnswers,
} from "./demo-state";

function storageWith(value: string): Storage {
  return {
    getItem: (key) => (key === DEMO_STORAGE_KEY ? value : null),
    length: 1,
    clear: () => undefined,
    key: () => DEMO_STORAGE_KEY,
    removeItem: () => undefined,
    setItem: () => undefined,
  };
}

describe("public demo scoring", () => {
  it("normalizes choice, text, and whitespace responses", () => {
    expect(normalizeAnswer("  not   given ")).toBe("NOT GIVEN");
  });

  it("scores the deterministic public exercise without network state", () => {
    const result = scoreDemoAnswers(
      { q1: "A", q2: "FALSE", q3: "B", q4: "31", q5: "TRUE" },
      "2026-08-19T08:00:00.000Z",
    );

    expect(result.attempt).toMatchObject({ correct: 4, total: 5 });
    expect(result.correctQuestionIds).toEqual(["q1", "q2", "q3", "q4"]);
    expect(result.attempt.id).toBe("demo-1787126400000");
  });

  it("rejects tampered browser-local history", () => {
    const result = scoreDemoAnswers(
      { q1: "A", q2: "FALSE", q3: "B", q4: "31", q5: "FALSE" },
      "2026-08-19T08:00:00.000Z",
    );
    const tampered = {
      ...result,
      attempt: { ...result.attempt, submittedAt: "not-a-date" },
    };

    expect(loadDemoResult(storageWith(JSON.stringify(tampered)))).toBeNull();
  });
});
