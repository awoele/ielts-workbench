import { z } from "zod";

export const AttemptIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(256);

export const AttemptSkillSchema = z.enum([
  "listening",
  "reading",
  "writing",
  "speaking",
]);

export const AttemptMarkingModeSchema = z.enum([
  "server_marked",
  "legacy_device",
  "self_marked",
]);

export const AttemptImportMarkingModeSchema = z.enum([
  "legacy_device",
  "self_marked",
]);

export const AttemptQuestionResultSchema = z.strictObject({
  question_id: AttemptIdentifierSchema,
  task_type: z.string().trim().min(1).max(96).nullable(),
  correct: z.boolean(),
});

const attemptContentShape = {
  attempt_id: AttemptIdentifierSchema,
  practice_id: AttemptIdentifierSchema,
  title: z.string().trim().min(1).max(256).nullable(),
  skill: AttemptSkillSchema.nullable(),
  submitted_at: z.iso.datetime({ offset: true }),
  correct: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  question_results: z.array(AttemptQuestionResultSchema).max(500),
} as const;

function validateAttemptCounts(
  record: {
    correct: number;
    total: number;
    question_results: Array<{ question_id: string; correct: boolean }>;
  },
  context: z.RefinementCtx,
): void {
  if (record.correct > record.total) {
    context.addIssue({
      code: "custom",
      path: ["correct"],
      message: "Correct answers cannot exceed the total.",
    });
  }
  if (record.question_results.length !== record.total) {
    context.addIssue({
      code: "custom",
      path: ["question_results"],
      message: "Question results must match the total question count.",
    });
  }

  const ids = new Set<string>();
  let correctResults = 0;
  for (const [index, result] of record.question_results.entries()) {
    if (ids.has(result.question_id)) {
      context.addIssue({
        code: "custom",
        path: ["question_results", index, "question_id"],
        message: "Question result ids must be unique within an attempt.",
      });
    }
    ids.add(result.question_id);
    if (result.correct) {
      correctResults += 1;
    }
  }
  if (correctResults !== record.correct) {
    context.addIssue({
      code: "custom",
      path: ["correct"],
      message: "Correct count must match the per-question results.",
    });
  }
}

export const AttemptImportRecordSchema = z
  .strictObject({
    ...attemptContentShape,
    marking_mode: AttemptImportMarkingModeSchema,
  })
  .superRefine(validateAttemptCounts);

export const AttemptRecordSchema = z
  .strictObject({
    ...attemptContentShape,
    marking_mode: AttemptMarkingModeSchema,
    received_at: z.iso.datetime({ offset: true }),
    server_sequence: z.number().int().positive(),
  })
  .superRefine(validateAttemptCounts);

export const AttemptImportRequestSchema = z
  .strictObject({
    records: z.array(AttemptImportRecordSchema).max(25),
  })
  .superRefine((request, context) => {
    const ids = new Set<string>();
    for (const [index, record] of request.records.entries()) {
      if (ids.has(record.attempt_id)) {
        context.addIssue({
          code: "custom",
          path: ["records", index, "attempt_id"],
          message: "Attempt ids must be unique within one import.",
        });
      }
      ids.add(record.attempt_id);
    }
  });

export const AttemptImportResponseSchema = z.strictObject({
  schema_version: z.literal("attempt-import.v1"),
  records: z.array(AttemptRecordSchema).max(25),
  sync_sequence: z.number().int().nonnegative(),
});

export const AttemptConflictResponseSchema = z.strictObject({
  error: z.strictObject({
    code: z.literal("attempt_id_conflict"),
    message: z.literal("Attempt id already belongs to different content."),
    fields: z.strictObject({
      attempt_id: AttemptIdentifierSchema,
    }),
  }),
});

export const AttemptListResponseSchema = z.strictObject({
  schema_version: z.literal("attempt-list.v1"),
  records: z.array(AttemptRecordSchema).max(100),
  next_after: z.number().int().nonnegative(),
  has_more: z.boolean(),
  sync_sequence: z.number().int().nonnegative(),
});

export const ProgressSummarySchema = z
  .strictObject({
    attempt_count: z.number().int().nonnegative(),
    correct: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    accuracy_percent: z.number().min(0).max(100),
  })
  .refine((summary) => summary.correct <= summary.total, {
    path: ["correct"],
    message: "Correct answers cannot exceed the total.",
  });

export const CoachNextSessionSchema = z.strictObject({
  practice_id: AttemptIdentifierSchema,
  title: z.string().trim().min(1).max(256),
  duration_minutes: z.number().int().min(15).max(30),
  completion_condition: z.string().trim().min(1).max(500),
});

export const CoachReportSchema = z.strictObject({
  conclusion: z.string().trim().min(1).max(1_000),
  evidence: z.array(z.string().trim().min(1).max(1_000)).max(20),
  priorities: z.array(z.string().trim().min(1).max(1_000)).max(3),
  next_session: CoachNextSessionSchema.nullable(),
});

export const ProgressResponseSchema = z.strictObject({
  schema_version: z.literal("progress.v1"),
  summary: ProgressSummarySchema,
  recent_attempts: z.array(AttemptRecordSchema).max(100),
  sync_sequence: z.number().int().nonnegative(),
  history_truncated: z.boolean(),
  coach: CoachReportSchema,
});

export type AttemptQuestionResult = z.infer<
  typeof AttemptQuestionResultSchema
>;
export type AttemptImportRecord = z.infer<typeof AttemptImportRecordSchema>;
export type AttemptRecord = z.infer<typeof AttemptRecordSchema>;
export type AttemptImportRequest = z.infer<typeof AttemptImportRequestSchema>;
export type AttemptImportResponse = z.infer<
  typeof AttemptImportResponseSchema
>;
export type AttemptConflictResponse = z.infer<
  typeof AttemptConflictResponseSchema
>;
export type AttemptListResponse = z.infer<typeof AttemptListResponseSchema>;
export type ProgressSummary = z.infer<typeof ProgressSummarySchema>;
export type CoachNextSession = z.infer<typeof CoachNextSessionSchema>;
export type CoachReport = z.infer<typeof CoachReportSchema>;
export type ProgressResponse = z.infer<typeof ProgressResponseSchema>;
