export type ContentKind =
  | "exercise"
  | "editorial"
  | "external"
  | "user-material";

export type ContentSkill =
  | "listening"
  | "reading"
  | "writing"
  | "speaking";

export type Capability =
  | "answer-sheet"
  | "ai-review"
  | "notebook"
  | "source-viewer"
  | "vocabulary-extractor"
  | "editorial-generator";

export interface ContentRef {
  readonly contentId: string;
  readonly kind: ContentKind;
  readonly title: string;
  readonly href: string;
}

export interface ContentItem extends ContentRef {
  readonly sourceLabel: string;
  readonly skills: readonly ContentSkill[];
  readonly difficulty: string | null;
  readonly estimatedMinutes: number | null;
  readonly capabilities: readonly Capability[];
  readonly saved: boolean;
  readonly queued: boolean;
}

export type StudyAnswerValue = string | string[];

export interface StudySessionPosition {
  readonly questionId: string | null;
  readonly elapsedSeconds: number;
  readonly readingPercent: number | null;
}

export interface StudySession {
  readonly id: string;
  readonly content: ContentRef;
  readonly status: "active" | "completed";
  readonly answers: Readonly<Record<string, StudyAnswerValue>>;
  readonly notes: string;
  readonly position: StudySessionPosition;
  readonly startedAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

export interface AttemptQuestionSummary {
  readonly questionId: string;
  readonly questionNumber: number;
  readonly taskType: string | null;
  readonly correct: boolean;
}

/**
 * A cloud-safe summary of submitted evidence. Raw answers and drafts are
 * intentionally absent; callers that need them must read the device record.
 */
export interface AttemptSummary {
  readonly attemptId: string;
  readonly contentId: string;
  readonly title: string;
  readonly submittedAt: string;
  readonly skill: ContentSkill | null;
  readonly markingMode:
    | "server_marked"
    | "legacy_device"
    | "self_marked";
  readonly correct: number;
  readonly total: number;
  readonly accuracyPercent: number | null;
  readonly questionResults: readonly AttemptQuestionSummary[];
}

export type ReviewSource =
  | {
      readonly kind: "attempt-question";
      readonly attemptId: string;
      readonly contentId: string;
      readonly questionId: string;
      readonly questionNumber: number;
      readonly taskType: string | null;
    }
  | { readonly kind: "material"; readonly materialId: string }
  | { readonly kind: "manual" }
  | {
      readonly kind: "editorial-paragraph";
      readonly articleSlug: string;
      readonly paragraphId: string;
      readonly sourceUrl?: string;
    };

interface ReviewItemBase {
  readonly id: string;
  readonly title: string;
  readonly source: ReviewSource;
  readonly dueAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MistakeReviewItem extends ReviewItemBase {
  readonly kind: "mistake";
  readonly source: Extract<ReviewSource, { kind: "attempt-question" }>;
  readonly status: "scheduled" | "completed";
  readonly prompt: string;
  readonly expectedAnswers: readonly string[];
  readonly explanation: string;
  readonly evidence: string;
  readonly errorType: string;
  readonly improvementAction: string;
}

export interface VocabularyReviewItem extends ReviewItemBase {
  readonly kind: "vocabulary";
  readonly cardId: string;
  readonly dueAt: string;
  readonly state: "new" | "learning" | "known";
  readonly successfulReviews: number;
}

export interface ExpressionReviewItem extends ReviewItemBase {
  readonly kind: "expression";
  readonly cardId: string;
  readonly dueAt: string;
  readonly state: "new" | "learning" | "known";
  readonly successfulReviews: number;
}

export interface FeedbackReviewItem extends ReviewItemBase {
  readonly kind: "feedback";
  readonly feedbackId: string;
  readonly status: "scheduled" | "completed";
}

export type ReviewItem =
  | MistakeReviewItem
  | VocabularyReviewItem
  | ExpressionReviewItem
  | FeedbackReviewItem;

export interface ReviewEvent {
  readonly id: string;
  readonly reviewItemId: string;
  readonly reviewKind: ReviewItem["kind"];
  readonly outcome: "again" | "remembered" | "completed" | "incorrect";
  readonly reviewedAt: string;
  readonly source: ReviewSource;
}

export interface SavedItem {
  readonly contentId: string;
  readonly savedAt: string | null;
}

export interface QueueItem {
  readonly id: string;
  readonly contentId: string;
  readonly enqueuedAt: string;
  readonly position: number;
}

export interface TodayTask {
  readonly id: string;
  readonly kind:
    | "resume-session"
    | "due-review"
    | "queue"
    | "coach"
    | "diagnostic";
  readonly priority: 1 | 2 | 3 | 4 | 5;
  readonly title: string;
  readonly actionLabel: "继续" | "开始" | `复习 ${number} 项`;
  readonly href: string;
  readonly sourceIds: readonly string[];
}
