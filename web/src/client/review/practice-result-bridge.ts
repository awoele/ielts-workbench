import type { VocabularyCardKind, VocabularyCardInput } from "../vocabulary/workspace";
import type {
  MistakeReviewItem,
  ReviewSource,
} from "../study-loop/model";
import type {
  PracticeQuestionResult,
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../shared/practice";

const ONE_DAY_MS = 24 * 60 * 60 * 1_000;

type AttemptQuestionSource = Extract<
  ReviewSource,
  { kind: "attempt-question" }
>;

export interface PracticeResultCardCapture {
  readonly kind: VocabularyCardKind;
  readonly target: string;
}

export type CapturedVocabularyCardInput = VocabularyCardInput & {
  readonly source: AttemptQuestionSource;
};

export class PracticeResultBridgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PracticeResultBridgeError";
  }
}

function assertNonBlank(value: string, label: string, max: number): string {
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > max) {
    throw new PracticeResultBridgeError(`${label} is invalid.`);
  }
  return normalized;
}

function assertTimestamp(value: string): string {
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || !/^\d{4}-\d{2}-\d{2}T/u.test(value)) {
    throw new PracticeResultBridgeError("The review timestamp is invalid.");
  }
  return new Date(milliseconds).toISOString();
}

function nextDay(timestamp: string): string {
  return new Date(Date.parse(timestamp) + ONE_DAY_MS).toISOString();
}

function attemptQuestionSource(
  result: PracticeQuestionResult,
  attemptId: string,
  contentId: string,
): AttemptQuestionSource {
  if (!Number.isInteger(result.number) || result.number <= 0) {
    throw new PracticeResultBridgeError("The question number is invalid.");
  }

  return {
    kind: "attempt-question",
    attemptId: assertNonBlank(attemptId, "Attempt ID", 180),
    contentId: assertNonBlank(contentId, "Content ID", 512),
    questionId: assertNonBlank(result.question_id, "Question ID", 180),
    questionNumber: result.number,
    taskType: result.task_type ?? null,
  };
}

export function mistakesFromSubmission(
  practiceSet: PracticeSetDetail,
  submission: PracticeSubmissionResponse,
  reviewedAt: string,
): MistakeReviewItem[] {
  if (practiceSet.source_class !== "synthetic") {
    throw new PracticeResultBridgeError(
      "Only synthetic practice can enter the local mistake store.",
    );
  }
  if (submission.set_id !== practiceSet.set_id) {
    throw new PracticeResultBridgeError(
      "The submission does not belong to this practice set.",
    );
  }

  const at = assertTimestamp(reviewedAt);
  const dueAt = nextDay(at);
  const attemptId = assertNonBlank(submission.attempt_id, "Attempt ID", 180);
  const contentId = `direct:${assertNonBlank(practiceSet.set_id, "Set ID", 180)}`;
  const questions = new Map(
    practiceSet.questions.map((question) => [question.question_id, question]),
  );
  const seen = new Set<string>();

  return submission.results
    .filter((result) => result.is_correct === false)
    .map((result) => {
      const question = questions.get(result.question_id);
      if (question === undefined) {
        throw new PracticeResultBridgeError(
          "The submission contains an unknown question.",
        );
      }
      if (seen.has(result.question_id)) {
        throw new PracticeResultBridgeError(
          "The submission contains a duplicate question result.",
        );
      }
      seen.add(result.question_id);

      const source: AttemptQuestionSource = {
        kind: "attempt-question",
        attemptId,
        contentId,
        questionId: result.question_id,
        questionNumber: question.number,
        taskType: question.task_type,
      };

      return {
        id: `mistake:${attemptId}:${result.question_id}`,
        kind: "mistake",
        title: `${practiceSet.title} · Question ${question.number}`,
        source,
        dueAt,
        createdAt: at,
        updatedAt: at,
        status: "scheduled",
        prompt: question.prompt,
        expectedAnswers: [...result.expected_answers],
        explanation: result.explanation,
        evidence: result.evidence,
        errorType: "",
        improvementAction: "",
      } satisfies MistakeReviewItem;
    });
}

export function cardInputFromResult(
  result: PracticeQuestionResult,
  attemptId: string,
  contentId: string,
  capture: PracticeResultCardCapture,
): CapturedVocabularyCardInput {
  if (!(["word", "phrase", "sentence"] as const).includes(capture.kind)) {
    throw new PracticeResultBridgeError("The vocabulary capture kind is invalid.");
  }

  const input = {
    material_id: null,
    kind: capture.kind,
    target: assertNonBlank(capture.target, "Selected target", 240),
    origin: "manual" as const,
    source: attemptQuestionSource(result, attemptId, contentId),
  };

  return input as CapturedVocabularyCardInput;
}
