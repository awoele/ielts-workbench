export const SKILLS = ["listening", "reading", "writing", "speaking"] as const;

export type Skill = (typeof SKILLS)[number];
export type ExamVariant = "academic" | "general_training" | "shared";
export type ResponseKind = "short_text" | "long_text" | "single_choice" | "multi_choice";
export type MarkingMode = "objective" | "self_review" | "coach_review";
export type AnswerValue = string | string[];

export interface Availability {
  status: "available" | "partial" | "unavailable";
  reason?: string | null;
}

export interface ExerciseSource {
  pack_id: string;
  title?: string;
  publisher?: string;
  copyright_status?: string;
  private_only?: boolean;
}

export interface ExerciseSummary {
  exercise_id: string;
  title: string;
  exam_variant: ExamVariant;
  skill: Skill;
  part: string;
  task_type: string;
  difficulty?: string;
  duration_seconds: number;
  question_count: number;
  pack_id?: string;
  copyright_status?: string;
  private_only?: boolean;
  available?: boolean;
  availability?: Availability | "available" | "partial" | "unavailable";
  source?: ExerciseSource;
}

export interface ContentBlock {
  block_id?: string;
  kind: "heading" | "text" | "passage" | "cue_card" | string;
  heading?: string;
  title?: string;
  text?: string;
  items?: string[];
}

export interface ResponseOption {
  value: string;
  label: string;
}

export interface ResponseField {
  field_id: string;
  label: string;
  kind: ResponseKind;
  required: boolean;
  prompt?: string;
  placeholder?: string;
  options?: Array<ResponseOption | string>;
}

export interface PracticeResource {
  asset_id: string;
  label?: string;
  media_type: string;
  url: string;
  resource_url?: string;
  role?: string;
  page_start?: number | null;
  page_end?: number | null;
}

export interface ExerciseDetail extends ExerciseSummary {
  instructions?: string;
  content_blocks: ContentBlock[];
  response_schema: {
    fields: ResponseField[];
  };
  marking: {
    mode: MarkingMode;
  };
  resources: PracticeResource[];
}

export interface FilterState {
  examVariant: "academic" | "general_training";
  skill: Skill | "all";
  part: string;
  packId: string;
}

export interface AttemptPayload {
  schema_version: "attempt.v1";
  client_submission_id: string;
  exercise_id: string;
  started_at: string;
  duration_seconds: number;
  answers: Record<string, AnswerValue>;
  learner_notes: string;
}

export interface AttemptSession {
  clientSubmissionId: string;
  exerciseId: string;
  startedAt: string;
  answers: Record<string, AnswerValue>;
  learnerNotes: string;
}

export interface ItemOutcome {
  question_id?: string;
  field_id?: string;
  status: "correct" | "incorrect" | "blank" | "unscored" | string;
  accepted_answers?: string[];
}

export interface ObjectiveScore {
  status?: "scored" | "unscored";
  correct?: number;
  total?: number;
  ratio?: number | null;
  items?: ItemOutcome[];
  answered_items?: number;
  correct_items?: number;
  accuracy?: number;
  item_results?: Record<string, boolean>;
}

export interface AttemptRecord {
  schema_version: string;
  attempt_id: string;
  client_submission_id: string;
  exercise_id: string;
  skill?: Skill;
  task_type?: string;
  started_at: string;
  submitted_at: string;
  duration_seconds: number;
  answers: Record<string, AnswerValue>;
  learner_notes?: string;
  objective_score?: ObjectiveScore | null;
  ai_review_status?: string | null;
  review_resources?: PracticeResource[];
}

export interface ProgressSkillRow {
  skill: Skill;
  attempt_count: number;
  answered_items?: number;
  correct_items?: number;
  objective_accuracy?: number | null;
}

export interface ProgressSummary {
  schema_version: string;
  attempt_count: number;
  last_attempt_at: string | null;
  by_skill: ProgressSkillRow[];
}
