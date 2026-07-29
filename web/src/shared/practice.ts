import { z } from "zod";

import { AttemptIdentifierSchema } from "./attempts";

export const PracticeSetIdSchema = z
  .string()
  .min(1)
  .max(96)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

export const PracticeQuestionTypeSchema = z.enum([
  "single_choice",
  "true_false_not_given",
  "gap_fill",
]);

export const PracticeTaskTypeSchema = z.enum([
  "multiple_choice",
  "true_false_not_given",
  "sentence_completion",
]);

const PracticeAnswerInputSchema = z
  .object({
    question_id: z.string().min(1).max(96),
    response: z.string().max(500),
  })
  .strict();

export const SubmitPracticeRequestSchema = z
  .object({
    attempt_id: AttemptIdentifierSchema.optional(),
    answers: z.array(PracticeAnswerInputSchema).max(64),
  })
  .strict()
  .superRefine((request, context) => {
    const seen = new Set<string>();
    for (const [index, answer] of request.answers.entries()) {
      if (seen.has(answer.question_id)) {
        context.addIssue({
          code: "custom",
          message: "question_id must be unique within one submission.",
          path: ["answers", index, "question_id"],
        });
      }
      seen.add(answer.question_id);
    }
  });

export interface PracticeSetSummary {
  set_id: string;
  revision: number;
  slug: string;
  title: string;
  description: string;
  exam_variant: "academic";
  skill: "reading";
  source_class: "synthetic";
  public_label: "ORIGINAL PRACTICE";
  duration_seconds: number;
  question_count: number;
  task_types: Array<
    "multiple_choice" | "true_false_not_given" | "sentence_completion"
  >;
}

export interface PracticePassageSection {
  section_label: string;
  text: string;
}

export interface PracticeQuestionOption {
  value: string;
  label: string;
}

export interface PracticeQuestion {
  question_id: string;
  number: number;
  task_type:
    | "multiple_choice"
    | "true_false_not_given"
    | "sentence_completion";
  question_type: "single_choice" | "true_false_not_given" | "gap_fill";
  prompt: string;
  options: PracticeQuestionOption[];
  answer_limit: string | null;
}

export interface PracticeSetDetail extends PracticeSetSummary {
  instructions: string;
  passage: {
    title: string;
    sections: PracticePassageSection[];
  };
  questions: PracticeQuestion[];
}

export interface PracticeSetListResponse {
  schema_version: "practice-set-list.v1";
  sets: PracticeSetSummary[];
}

export interface PracticeSetResponse {
  schema_version: "practice-set.v1";
  set: PracticeSetDetail;
}

export interface PracticeQuestionResult {
  question_id: string;
  number: number;
  task_type: PracticeQuestion["task_type"];
  prompt: string;
  learner_response: string | null;
  normalized_response: string | null;
  is_correct: boolean;
  expected_answers: string[];
  explanation: string;
  evidence: string;
}

export interface PracticeSubmissionResponse {
  schema_version: "practice-submission.v1";
  attempt_id: string;
  set_id: string;
  submitted_at: string;
  answered_count: number;
  question_count: number;
  correct_count: number;
  accuracy_percent: number;
  results: PracticeQuestionResult[];
}

export type SubmitPracticeRequest = z.infer<
  typeof SubmitPracticeRequestSchema
>;
