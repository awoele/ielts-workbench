import { z } from "zod";

export const AiReviewKindSchema = z.enum([
  "writing_task_2",
  "speaking_transcript",
  "reading_mistake_review",
]);

export const AiReviewRequestSchema = z.strictObject({
  kind: AiReviewKindSchema,
  question: z.string().trim().min(1).max(8_000),
  response: z.string().trim().min(1).max(24_000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type AiReviewKind = z.infer<typeof AiReviewKindSchema>;
export type AiReviewRequest = z.infer<typeof AiReviewRequestSchema>;

export interface AiReviewCriterion {
  name: string;
  band: number;
  evidence: string[];
  feedback: string;
  next_step: string;
}

export interface AiReviewImprovement {
  priority: number;
  issue: string;
  evidence: string;
  action: string;
}

export interface AiReviewResult {
  estimated_band: number;
  confidence: "low" | "medium" | "high";
  summary: string;
  criteria: AiReviewCriterion[];
  strengths: string[];
  improvements: AiReviewImprovement[];
  word_count?: number;
  transcript_note?: string;
  mistake_patterns?: string[];
}

export interface AiReviewResponse {
  schema_version: "ai-review.v1";
  evaluator: string;
  model: string;
  result: AiReviewResult;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
}
