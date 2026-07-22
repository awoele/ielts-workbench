import { z } from "zod";

import type { PracticeQuestionResult } from "../../shared/practice";

export const PracticeAnswerKeySchema = z
  .object({
    accepted: z.array(z.string().min(1)).min(1),
    normalization: z.enum(["choice", "tfng", "text"]),
  })
  .strict();

export interface MarkablePracticeQuestion {
  question_id: string;
  number: number;
  task_type: PracticeQuestionResult["task_type"];
  prompt: string;
  answer_key_json: string;
  explanation: string;
  evidence: string;
}

function normalizeWhitespace(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function normalizePracticeAnswer(
  value: string,
  mode: "choice" | "tfng" | "text",
): string {
  const normalized = normalizeWhitespace(value);

  if (mode === "choice") {
    return normalized.toUpperCase();
  }

  if (mode === "tfng") {
    const compact = normalized
      .toUpperCase()
      .replace(/[\-_]+/gu, " ")
      .replace(/\s+/gu, " ");
    return compact === "NOTGIVEN" ? "NOT GIVEN" : compact;
  }

  return normalized
    .replace(/[\u2018\u2019]/gu, "'")
    .replace(/[.!?]+$/gu, "")
    .toLocaleLowerCase("en");
}

export function markPracticeQuestion(
  question: MarkablePracticeQuestion,
  learnerResponse: string | null,
): PracticeQuestionResult {
  const key = PracticeAnswerKeySchema.parse(
    JSON.parse(question.answer_key_json) as unknown,
  );
  const normalizedResponse =
    learnerResponse === null
      ? null
      : normalizePracticeAnswer(learnerResponse, key.normalization);
  const accepted = key.accepted.map((answer) =>
    normalizePracticeAnswer(answer, key.normalization),
  );

  return {
    question_id: question.question_id,
    number: question.number,
    task_type: question.task_type,
    prompt: question.prompt,
    learner_response: learnerResponse,
    normalized_response: normalizedResponse,
    is_correct:
      normalizedResponse !== null && accepted.includes(normalizedResponse),
    expected_answers: [...key.accepted],
    explanation: question.explanation,
    evidence: question.evidence,
  };
}
