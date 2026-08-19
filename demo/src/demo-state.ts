import {
  demoPassage,
  demoQuestions,
  type DemoAttempt,
} from "./data";

export interface DemoResult {
  attempt: DemoAttempt;
  answers: Readonly<Record<string, string>>;
  correctQuestionIds: readonly string[];
}

export const DEMO_STORAGE_KEY = "ielts-workbench.public-demo.v1";

export function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/gu, " ").toLocaleUpperCase("en");
}

export function scoreDemoAnswers(
  answers: Readonly<Record<string, string>>,
  submittedAt = new Date().toISOString(),
): DemoResult {
  const correctQuestionIds = demoQuestions
    .filter(
      (question) =>
        normalizeAnswer(answers[question.id] ?? "") ===
        normalizeAnswer(question.answer),
    )
    .map((question) => question.id);

  return {
    attempt: {
      id: `demo-${Date.parse(submittedAt)}`,
      title: demoPassage.title,
      submittedAt,
      correct: correctQuestionIds.length,
      total: demoQuestions.length,
    },
    answers: { ...answers },
    correctQuestionIds,
  };
}

export function loadDemoResult(storage: Storage = window.localStorage): DemoResult | null {
  try {
    const raw = storage.getItem(DEMO_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Partial<DemoResult>;
    const attempt = parsed.attempt;
    if (
      attempt === undefined ||
      typeof attempt.id !== "string" ||
      typeof attempt.title !== "string" ||
      typeof attempt.submittedAt !== "string" ||
      !Number.isFinite(Date.parse(attempt.submittedAt)) ||
      !Number.isInteger(attempt.correct) ||
      !Number.isInteger(attempt.total) ||
      attempt.total !== demoQuestions.length ||
      attempt.correct < 0 ||
      attempt.correct > attempt.total ||
      parsed.answers === undefined ||
      typeof parsed.answers !== "object" ||
      parsed.answers === null ||
      Object.entries(parsed.answers).some(
        ([questionId, answer]) =>
          !demoQuestions.some((question) => question.id === questionId) ||
          typeof answer !== "string",
      ) ||
      !Array.isArray(parsed.correctQuestionIds) ||
      parsed.correctQuestionIds.some(
        (questionId) =>
          typeof questionId !== "string" ||
          !demoQuestions.some((question) => question.id === questionId),
      ) ||
      new Set(parsed.correctQuestionIds).size !== parsed.correctQuestionIds.length ||
      parsed.correctQuestionIds.length !== attempt.correct
    ) {
      return null;
    }
    return parsed as DemoResult;
  } catch {
    return null;
  }
}

export function saveDemoResult(
  result: DemoResult,
  storage: Storage = window.localStorage,
): void {
  storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(result));
}

export function resetDemo(storage: Storage = window.localStorage): void {
  storage.removeItem(DEMO_STORAGE_KEY);
}
