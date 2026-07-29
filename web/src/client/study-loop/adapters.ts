import { practicePath } from "../app/router";
import type { DevicePracticeRecord } from "../practice/device-records";
import type { PracticeIndexItem } from "../practice/question-index";
import type { VocabularyCard } from "../vocabulary/workspace";
import type {
  AttemptSummary,
  Capability,
  ContentItem,
  ContentKind,
  ExpressionReviewItem,
  ReviewSource,
  SavedItem,
  VocabularyReviewItem,
} from "./model";

export interface ContentRelationState {
  readonly savedIds: ReadonlySet<string>;
  readonly queuedIds: ReadonlySet<string>;
}

function contentKind(item: PracticeIndexItem): ContentKind {
  return item.kind === "website" ? "external" : "exercise";
}

function contentDifficulty(item: PracticeIndexItem): string | null {
  if (item.kind !== "official") return null;
  return item.item.difficulty === "unspecified"
    ? null
    : item.item.difficulty;
}

function estimatedMinutes(item: PracticeIndexItem): number | null {
  if (item.kind === "website") return null;
  const durationSeconds =
    item.kind === "direct"
      ? item.set.duration_seconds
      : item.item.duration_seconds;
  return Math.max(1, Math.ceil(durationSeconds / 60));
}

function contentCapabilities(item: PracticeIndexItem): readonly Capability[] {
  const capabilities: Capability[] = ["answer-sheet", "source-viewer"];

  if (item.kind !== "direct") {
    capabilities.push("notebook");
  }
  if (item.selfCheck) {
    capabilities.push("ai-review");
  }
  if (
    item.skills.some(
      (skill) =>
        skill === "reading" || skill === "writing" || skill === "speaking",
    )
  ) {
    capabilities.push("vocabulary-extractor");
  }

  return capabilities;
}

/**
 * Reduces heterogeneous practice rows to routing and capability metadata.
 * Nested prompts, resources, source URLs, and answer keys are never copied.
 */
export function adaptPracticeIndexItem(
  item: PracticeIndexItem,
  state: ContentRelationState,
): ContentItem {
  return {
    contentId: item.id,
    kind: contentKind(item),
    title: item.title,
    href: practicePath(item.id),
    sourceLabel: item.sourceLabel,
    skills: [...item.skills],
    difficulty: contentDifficulty(item),
    estimatedMinutes: estimatedMinutes(item),
    capabilities: contentCapabilities(item),
    saved: state.savedIds.has(item.id),
    queued: state.queuedIds.has(item.id),
  };
}

function attemptContentId(practiceId: string): string {
  if (/^(?:direct|official|website|editorial|user-material):/u.test(practiceId)) {
    return practiceId;
  }
  if (practiceId.startsWith("own-material-")) {
    return `user-material:${practiceId}`;
  }
  return `direct:${practiceId}`;
}

/**
 * Removes answer-rich device data at the adapter boundary. The result is safe
 * for history indexes, Today planning, and the existing compact cloud scope.
 */
export function adaptDeviceAttempt(
  record: DevicePracticeRecord,
): AttemptSummary {
  return {
    attemptId: record.attempt_id,
    contentId: attemptContentId(record.practice_id),
    title: record.title ?? record.practice_id,
    submittedAt: record.submitted_at,
    skill: record.skill ?? null,
    markingMode: record.marking_mode ?? "legacy_device",
    correct: record.correct,
    total: record.total,
    accuracyPercent:
      record.total === 0
        ? null
        : Math.round((record.correct / record.total) * 10_000) / 100,
    questionResults: record.question_results.map((result, index) => ({
      questionId: result.question_id,
      questionNumber: index + 1,
      taskType: result.task_type ?? null,
      correct: result.correct,
    })),
  };
}

type VocabularyCardReviewFields = {
  readonly source?: unknown;
  readonly successful_reviews?: unknown;
  readonly due_at?: unknown;
};

function optionalReviewFields(card: VocabularyCard): VocabularyCardReviewFields {
  return card as VocabularyCard & VocabularyCardReviewFields;
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseReviewSource(value: unknown): ReviewSource | null {
  if (typeof value !== "object" || value === null || !("kind" in value)) {
    return null;
  }
  const source = value as Record<string, unknown>;

  if (source.kind === "manual") return { kind: "manual" };
  if (source.kind === "material" && isNonBlankString(source.materialId)) {
    return { kind: "material", materialId: source.materialId };
  }
  if (
    source.kind === "editorial-paragraph" &&
    isNonBlankString(source.articleSlug) &&
    isNonBlankString(source.paragraphId)
  ) {
    return {
      kind: "editorial-paragraph",
      articleSlug: source.articleSlug,
      paragraphId: source.paragraphId,
    };
  }
  if (
    source.kind === "attempt-question" &&
    isNonBlankString(source.attemptId) &&
    isNonBlankString(source.contentId) &&
    isNonBlankString(source.questionId) &&
    typeof source.questionNumber === "number" &&
    Number.isInteger(source.questionNumber) &&
    source.questionNumber > 0 &&
    (source.taskType === null || typeof source.taskType === "string")
  ) {
    return {
      kind: "attempt-question",
      attemptId: source.attemptId,
      contentId: source.contentId,
      questionId: source.questionId,
      questionNumber: source.questionNumber,
      taskType: source.taskType,
    };
  }
  return null;
}

function vocabularySource(card: VocabularyCard): ReviewSource {
  const explicitSource = parseReviewSource(optionalReviewFields(card).source);
  if (explicitSource !== null) return explicitSource;
  return card.material_id === null
    ? { kind: "manual" }
    : { kind: "material", materialId: card.material_id };
}

function successfulReviewCount(card: VocabularyCard): number {
  const value = optionalReviewFields(card).successful_reviews;
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : card.review_count;
}

function vocabularyDueAt(card: VocabularyCard): string {
  const dueAt = optionalReviewFields(card).due_at;
  return isNonBlankString(dueAt)
    ? dueAt
    : (card.last_reviewed_at ?? card.created_at);
}

/**
 * Creates only an index card. Learner meanings, source excerpts, examples, and
 * collocations remain inside the device-private vocabulary workspace.
 */
export function adaptVocabularyCard(
  card: VocabularyCard,
): VocabularyReviewItem | ExpressionReviewItem {
  const common = {
    id: `${card.kind === "word" ? "vocabulary" : "expression"}:${card.id}`,
    cardId: card.id,
    title: card.target,
    source: vocabularySource(card),
    dueAt: vocabularyDueAt(card),
    state: card.state,
    successfulReviews: successfulReviewCount(card),
    createdAt: card.created_at,
    updatedAt: card.updated_at,
  } as const;

  return card.kind === "word"
    ? { ...common, kind: "vocabulary" }
    : { ...common, kind: "expression" };
}

export function adaptFavoriteIds(ids: readonly string[]): SavedItem[] {
  const normalized = ids
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  return [...new Set(normalized)].map((contentId) => ({
    contentId,
    savedAt: null,
  }));
}
