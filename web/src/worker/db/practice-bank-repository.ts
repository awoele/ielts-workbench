import { z } from "zod";

import type {
  PracticeQuestion,
  PracticeSetDetail,
  PracticeSetListResponse,
  PracticeSetSummary,
  PracticeSubmissionResponse,
  SubmitPracticeRequest,
} from "../../shared/practice";
import {
  markPracticeQuestion,
  type MarkablePracticeQuestion,
} from "../practice/marking";

const PassageSchema = z
  .object({
    title: z.string().min(1),
    sections: z
      .array(
        z
          .object({
            section_label: z.string().min(1),
            text: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const QuestionOptionsSchema = z.array(
  z
    .object({
      value: z.string().min(1),
      label: z.string().min(1),
    })
    .strict(),
);

const TaskTypesSchema = z.array(
  z.enum([
    "multiple_choice",
    "true_false_not_given",
    "sentence_completion",
  ]),
);

interface PracticeSetRow {
  set_id: string;
  revision: number;
  slug: string;
  title: string;
  description: string;
  exam_variant: string;
  skill: string;
  source_class: string;
  public_label: string;
  instructions: string;
  duration_seconds: number;
  question_count: number;
  task_types_json: string;
  passage_json: string;
}

interface PublicPracticeQuestionRow {
  question_id: string;
  position: number;
  task_type: PracticeQuestion["task_type"];
  question_type: PracticeQuestion["question_type"];
  prompt: string;
  options_json: string;
  answer_limit: string | null;
}

interface MarkingPracticeQuestionRow
  extends PublicPracticeQuestionRow,
    MarkablePracticeQuestion {}

export type PracticeBankErrorCode =
  | "set_not_found"
  | "question_not_in_set";

export class PracticeBankError extends Error {
  constructor(readonly code: PracticeBankErrorCode) {
    super(code);
    this.name = "PracticeBankError";
  }
}

function parseJson<T>(raw: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(raw) as unknown);
}

function toSetSummary(row: PracticeSetRow): PracticeSetSummary {
  if (
    row.exam_variant !== "academic" ||
    row.skill !== "reading" ||
    row.source_class !== "synthetic" ||
    row.public_label !== "ORIGINAL PRACTICE"
  ) {
    throw new Error("D1 returned an unsupported practice-set provenance");
  }

  return {
    set_id: row.set_id,
    revision: row.revision,
    slug: row.slug,
    title: row.title,
    description: row.description,
    exam_variant: "academic",
    skill: "reading",
    source_class: "synthetic",
    public_label: "ORIGINAL PRACTICE",
    duration_seconds: row.duration_seconds,
    question_count: row.question_count,
    task_types: parseJson(row.task_types_json, TaskTypesSchema),
  };
}

function toQuestion(row: PublicPracticeQuestionRow): PracticeQuestion {
  return {
    question_id: row.question_id,
    number: row.position,
    task_type: z
      .enum([
        "multiple_choice",
        "true_false_not_given",
        "sentence_completion",
      ])
      .parse(row.task_type),
    question_type: z
      .enum(["single_choice", "true_false_not_given", "gap_fill"])
      .parse(row.question_type),
    prompt: row.prompt,
    options: parseJson(row.options_json, QuestionOptionsSchema),
    answer_limit: row.answer_limit,
  };
}

export class PracticeBankRepository {
  constructor(private readonly db: D1Database) {}

  private async getPublishedSetRow(
    setId: string,
  ): Promise<PracticeSetRow | null> {
    return this.db
      .prepare(
        `SELECT set_id, revision, slug, title, description, exam_variant,
                skill, source_class, public_label, instructions,
                duration_seconds, question_count, task_types_json,
                passage_json
         FROM practice_sets
         WHERE set_id = ?
           AND status = 'published'
         LIMIT 1`,
      )
      .bind(setId)
      .first<PracticeSetRow>();
  }

  private async getPublicQuestionRows(
    setId: string,
  ): Promise<PublicPracticeQuestionRow[]> {
    const rows = await this.db
      .prepare(
        `SELECT question_id, position, task_type, question_type, prompt,
                options_json, answer_limit
         FROM practice_questions
         WHERE set_id = ?
         ORDER BY position`,
      )
      .bind(setId)
      .all<PublicPracticeQuestionRow>();

    return rows.results;
  }

  private async getMarkingQuestionRows(
    setId: string,
  ): Promise<MarkingPracticeQuestionRow[]> {
    const rows = await this.db
      .prepare(
        `SELECT question_id, position AS number, position, task_type,
                question_type, prompt, options_json, answer_limit,
                answer_key_json, explanation, evidence
         FROM practice_questions
         WHERE set_id = ?
         ORDER BY position`,
      )
      .bind(setId)
      .all<MarkingPracticeQuestionRow>();

    return rows.results;
  }

  async listSets(): Promise<PracticeSetListResponse> {
    const rows = await this.db
      .prepare(
        `SELECT set_id, revision, slug, title, description, exam_variant,
                skill, source_class, public_label, instructions,
                duration_seconds, question_count, task_types_json,
                passage_json
         FROM practice_sets
         WHERE status = 'published'
         ORDER BY published_at DESC, set_id`,
      )
      .all<PracticeSetRow>();

    return {
      schema_version: "practice-set-list.v1",
      sets: rows.results.map(toSetSummary),
    };
  }

  async getSet(setId: string): Promise<PracticeSetDetail | null> {
    const row = await this.getPublishedSetRow(setId);
    if (row === null) {
      return null;
    }
    const questions = await this.getPublicQuestionRows(setId);
    if (questions.length !== row.question_count) {
      throw new Error("Practice-set question count does not match D1 rows");
    }

    return {
      ...toSetSummary(row),
      instructions: row.instructions,
      passage: parseJson(row.passage_json, PassageSchema),
      questions: questions.map(toQuestion),
    };
  }

  async submit(
    setId: string,
    submission: SubmitPracticeRequest,
    now: Date = new Date(),
  ): Promise<Omit<PracticeSubmissionResponse, "attempt_id">> {
    const set = await this.getPublishedSetRow(setId);
    if (set === null) {
      throw new PracticeBankError("set_not_found");
    }
    const questions = await this.getMarkingQuestionRows(setId);
    if (questions.length !== set.question_count) {
      throw new Error("Practice-set question count does not match D1 rows");
    }

    const questionIds = new Set(questions.map((question) => question.question_id));
    if (
      submission.answers.some(
        (answer) => !questionIds.has(answer.question_id),
      )
    ) {
      throw new PracticeBankError("question_not_in_set");
    }

    const responses = new Map(
      submission.answers.map((answer) => [
        answer.question_id,
        answer.response,
      ]),
    );
    const results = questions.map((question) =>
      markPracticeQuestion(
        question,
        responses.get(question.question_id) ?? null,
      ),
    );
    const correctCount = results.filter((result) => result.is_correct).length;

    return {
      schema_version: "practice-submission.v1",
      set_id: setId,
      submitted_at: now.toISOString(),
      answered_count: submission.answers.filter(
        (answer) => answer.response.trim().length > 0,
      ).length,
      question_count: set.question_count,
      correct_count: correctCount,
      accuracy_percent:
        Math.round((correctCount * 10_000) / set.question_count) / 100,
      results,
    };
  }
}
