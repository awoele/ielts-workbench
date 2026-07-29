import { describe, expect, it } from "vitest";

import {
  PracticeResultBridgeError,
  cardInputFromResult,
  mistakesFromSubmission,
} from "../../src/client/review/practice-result-bridge";
import type {
  PracticeQuestionResult,
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../src/shared/practice";

const practiceSet: PracticeSetDetail = {
  set_id: "original-reading-pocket-wetlands-v1",
  revision: 1,
  slug: "pocket-wetlands",
  title: "Pocket Wetlands",
  description: "Synthetic IELTS-style reading practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 2,
  task_types: ["multiple_choice", "true_false_not_given"],
  instructions: "Read the passage and answer the questions.",
  passage: {
    title: "Pocket Wetlands",
    sections: [{ section_label: "A", text: "Repository-authored text." }],
  },
  questions: [
    {
      question_id: "wetlands-q01",
      number: 1,
      task_type: "multiple_choice",
      question_type: "single_choice",
      prompt: "Which benefit is described?",
      options: [
        { value: "A", label: "Cooling" },
        { value: "B", label: "Parking" },
      ],
      answer_limit: null,
    },
    {
      question_id: "wetlands-q02",
      number: 2,
      task_type: "true_false_not_given",
      question_type: "true_false_not_given",
      prompt: "Pocket wetlands never require irrigation.",
      options: [],
      answer_limit: null,
    },
  ],
};

const results: PracticeQuestionResult[] = [
  {
    question_id: "wetlands-q01",
    number: 1,
    task_type: "multiple_choice",
    prompt: "Which benefit is described?",
    learner_response: "A",
    normalized_response: "A",
    is_correct: true,
    expected_answers: ["A"],
    explanation: "Cooling is stated directly.",
    evidence: "The first paragraph names cooling.",
  },
  {
    question_id: "wetlands-q02",
    number: 2,
    task_type: "true_false_not_given",
    prompt: "Pocket wetlands never require irrigation.",
    learner_response: "TRUE",
    normalized_response: "TRUE",
    is_correct: false,
    expected_answers: ["FALSE"],
    explanation: "The absolute claim contradicts the passage.",
    evidence: "Irrigation may be needed in summer.",
  },
];

const submission: PracticeSubmissionResponse = {
  schema_version: "practice-submission.v1",
  attempt_id: "attempt-01",
  set_id: practiceSet.set_id,
  submitted_at: "2026-07-29T07:59:00.000Z",
  answered_count: 2,
  question_count: 2,
  correct_count: 1,
  accuracy_percent: 50,
  results,
};

describe("practice-result bridge", () => {
  it("creates one next-day mistake per incorrect synthetic result", () => {
    const items = mistakesFromSubmission(
      practiceSet,
      submission,
      "2026-07-29T08:00:00.000Z",
    );

    expect(items.map((item) => item.id)).toEqual([
      "mistake:attempt-01:wetlands-q02",
    ]);
    expect(items[0]).toMatchObject({
      dueAt: "2026-07-30T08:00:00.000Z",
      prompt: results[1].prompt,
      expectedAnswers: ["FALSE"],
      explanation: results[1].explanation,
      evidence: results[1].evidence,
      source: {
        kind: "attempt-question",
        attemptId: "attempt-01",
        contentId: "direct:original-reading-pocket-wetlands-v1",
        questionId: "wetlands-q02",
        questionNumber: 2,
        taskType: "true_false_not_given",
      },
    });
    expect(items[0]).not.toHaveProperty("learnerResponse");
    expect(items[0]).not.toHaveProperty("learner_response");
    expect(JSON.stringify(items)).not.toContain("TRUE");
  });

  it("refuses non-synthetic sets and mismatched submissions", () => {
    const official = {
      ...practiceSet,
      source_class: "official_sample",
    } as unknown as PracticeSetDetail;

    expect(() =>
      mistakesFromSubmission(official, submission, "2026-07-29T08:00:00.000Z"),
    ).toThrowError(PracticeResultBridgeError);
    expect(() =>
      mistakesFromSubmission(
        practiceSet,
        { ...submission, set_id: "another-set" },
        "2026-07-29T08:00:00.000Z",
      ),
    ).toThrowError(PracticeResultBridgeError);
  });

  it("captures only the selected target and its attempt-question pointer", () => {
    const card = cardInputFromResult(
      results[1],
      submission.attempt_id,
      `direct:${practiceSet.set_id}`,
      { kind: "phrase", target: "  require irrigation  " },
    );

    expect(card).toEqual({
      material_id: null,
      kind: "phrase",
      target: "require irrigation",
      origin: "manual",
      source: {
        kind: "attempt-question",
        attemptId: "attempt-01",
        contentId: "direct:original-reading-pocket-wetlands-v1",
        questionId: "wetlands-q02",
        questionNumber: 2,
        taskType: "true_false_not_given",
      },
    });
    expect(card).not.toHaveProperty("meaning_en");
    expect(card).not.toHaveProperty("meaning_zh");
    expect(card).not.toHaveProperty("learner_response");
    expect(card).not.toHaveProperty("prompt");
  });
});
