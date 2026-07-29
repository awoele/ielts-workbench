import { z } from "zod";

import type { MistakeReviewItem } from "../study-loop/model";
import type { StudyLoopStorage } from "../study-loop/session-store";

export const REVIEW_ITEMS_STORAGE_KEY = "ielts-workbench.review-items.v1";

const REVIEW_ITEMS_SCHEMA_VERSION = "review-items.v1" as const;
const ONE_DAY_MS = 24 * 60 * 60 * 1_000;

export type ReviewStoreErrorCode =
  | "invalid_storage"
  | "invalid_input"
  | "not_found"
  | "write_failed";

export class ReviewStoreError extends Error {
  constructor(
    readonly code: ReviewStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ReviewStoreError";
  }
}

export interface ReviewStore {
  listMistakes(): MistakeReviewItem[];
  getMistake(id: string): MistakeReviewItem | null;
  upsertMistakes(items: readonly MistakeReviewItem[]): MistakeReviewItem[];
  updateMistakeNotes(
    id: string,
    notes: { errorType: string; improvementAction: string },
  ): MistakeReviewItem;
  recordMistakeRedo(
    id: string,
    correct: boolean,
    reviewedAt?: string,
  ): MistakeReviewItem;
}

const TimestampSchema = z.iso.datetime();

const AttemptQuestionSourceSchema = z
  .object({
    kind: z.literal("attempt-question"),
    attemptId: z.string().trim().min(1).max(180),
    contentId: z.string().trim().min(1).max(512),
    questionId: z.string().trim().min(1).max(180),
    questionNumber: z.number().int().positive().max(10_000),
    taskType: z.string().trim().min(1).max(180).nullable(),
  })
  .strict();

const MistakeReviewItemSchema = z
  .object({
    id: z.string().trim().min(1).max(512),
    kind: z.literal("mistake"),
    title: z.string().trim().min(1).max(500),
    source: AttemptQuestionSourceSchema,
    dueAt: TimestampSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    status: z.enum(["scheduled", "completed"]),
    prompt: z.string().max(10_000),
    expectedAnswers: z.array(z.string().max(2_000)).max(64),
    explanation: z.string().max(20_000),
    evidence: z.string().max(20_000),
    errorType: z.string().max(5_000),
    improvementAction: z.string().max(10_000),
  })
  .strict()
  .superRefine((item, context) => {
    if (item.status === "scheduled" && item.dueAt === null) {
      context.addIssue({
        code: "custom",
        path: ["dueAt"],
        message: "A scheduled mistake must have a due time.",
      });
    }
    if (item.status === "completed" && item.dueAt !== null) {
      context.addIssue({
        code: "custom",
        path: ["dueAt"],
        message: "A completed mistake cannot remain due.",
      });
    }
  });

const ReviewEnvelopeSchema = z
  .object({
    schema_version: z.literal(REVIEW_ITEMS_SCHEMA_VERSION),
    mistakes: z.array(MistakeReviewItemSchema).max(5_000),
  })
  .strict()
  .superRefine((envelope, context) => {
    const ids = new Set<string>();
    for (const [index, item] of envelope.mistakes.entries()) {
      if (ids.has(item.id)) {
        context.addIssue({
          code: "custom",
          path: ["mistakes", index, "id"],
          message: "Mistake IDs must be unique.",
        });
      }
      ids.add(item.id);
    }
  });

const MistakeListSchema = z
  .array(MistakeReviewItemSchema)
  .max(5_000)
  .superRefine((items, context) => {
    const ids = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (ids.has(item.id)) {
        context.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "Mistake IDs must be unique within one update.",
        });
      }
      ids.add(item.id);
    }
  });

const MistakeNotesSchema = z
  .object({
    errorType: z.string().max(5_000),
    improvementAction: z.string().max(10_000),
  })
  .strict();

type ReviewEnvelope = z.infer<typeof ReviewEnvelopeSchema>;
type StoredMistakeReviewItem = z.infer<typeof MistakeReviewItemSchema>;

function defaultClock(): string {
  return new Date().toISOString();
}

function defaultStorage(): StudyLoopStorage {
  if (typeof window === "undefined") {
    throw new ReviewStoreError(
      "invalid_input",
      "Browser storage is unavailable.",
    );
  }
  return window.localStorage;
}

function assertTimestamp(value: string): string {
  if (!TimestampSchema.safeParse(value).success) {
    throw new ReviewStoreError(
      "invalid_input",
      "A valid review timestamp is required.",
    );
  }
  return value;
}

function nextDay(timestamp: string): string {
  return new Date(Date.parse(timestamp) + ONE_DAY_MS).toISOString();
}

function cloneMistake(item: MistakeReviewItem): MistakeReviewItem {
  return {
    ...item,
    source: { ...item.source },
    expectedAnswers: [...item.expectedAnswers],
  };
}

function parseMistakes(
  items: readonly MistakeReviewItem[],
): StoredMistakeReviewItem[] {
  const parsed = MistakeListSchema.safeParse(items);
  if (!parsed.success) {
    throw new ReviewStoreError(
      "invalid_input",
      "The mistake review update is invalid.",
    );
  }
  return parsed.data.map((item) => ({
    ...item,
    source: { ...item.source },
    expectedAnswers: [...item.expectedAnswers],
  }));
}

export function createReviewStore(
  storage: StudyLoopStorage = defaultStorage(),
  clock: () => string = defaultClock,
): ReviewStore {
  function read(): ReviewEnvelope {
    try {
      const raw = storage.getItem(REVIEW_ITEMS_STORAGE_KEY);
      if (raw === null) {
        return {
          schema_version: REVIEW_ITEMS_SCHEMA_VERSION,
          mistakes: [],
        };
      }

      const parsed = ReviewEnvelopeSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        throw new Error("invalid envelope");
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof ReviewStoreError) {
        throw error;
      }
      throw new ReviewStoreError(
        "invalid_storage",
        "Stored mistake reviews are invalid and were left unchanged.",
      );
    }
  }

  function write(envelope: ReviewEnvelope): void {
    const parsed = ReviewEnvelopeSchema.safeParse(envelope);
    if (!parsed.success) {
      throw new ReviewStoreError(
        "invalid_input",
        "The mistake review update is invalid.",
      );
    }

    try {
      storage.setItem(REVIEW_ITEMS_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      throw new ReviewStoreError(
        "write_failed",
        "Mistake reviews could not be saved on this device.",
      );
    }
  }

  function mistakeIndex(
    items: readonly { readonly id: string }[],
    id: string,
  ): number {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) {
      throw new ReviewStoreError("not_found", "Mistake review not found.");
    }
    return index;
  }

  return {
    listMistakes() {
      return read().mistakes.map(cloneMistake);
    },

    getMistake(id) {
      const item = read().mistakes.find((candidate) => candidate.id === id);
      return item === undefined ? null : cloneMistake(item);
    },

    upsertMistakes(items) {
      const incoming = parseMistakes(items);
      const envelope = read();
      const existingIds = new Set(envelope.mistakes.map((item) => item.id));
      const additions = incoming.filter((item) => !existingIds.has(item.id));

      if (additions.length === 0) {
        return envelope.mistakes.map(cloneMistake);
      }

      const mistakes = [...envelope.mistakes, ...additions];
      write({ ...envelope, mistakes });
      return mistakes.map(cloneMistake);
    },

    updateMistakeNotes(id, notes) {
      const parsedNotes = MistakeNotesSchema.safeParse(notes);
      if (!parsedNotes.success) {
        throw new ReviewStoreError(
          "invalid_input",
          "The mistake notes are invalid.",
        );
      }
      const envelope = read();
      const index = mistakeIndex(envelope.mistakes, id);
      const updated: StoredMistakeReviewItem = {
        ...envelope.mistakes[index],
        ...parsedNotes.data,
        updatedAt: assertTimestamp(clock()),
      };
      const mistakes = [...envelope.mistakes];
      mistakes[index] = updated;
      write({ ...envelope, mistakes });
      return cloneMistake(updated);
    },

    recordMistakeRedo(id, correct, reviewedAt = clock()) {
      if (typeof correct !== "boolean") {
        throw new ReviewStoreError(
          "invalid_input",
          "A redo result must be true or false.",
        );
      }
      const at = assertTimestamp(reviewedAt);
      const envelope = read();
      const index = mistakeIndex(envelope.mistakes, id);
      const updated: StoredMistakeReviewItem = {
        ...envelope.mistakes[index],
        status: correct ? "completed" : "scheduled",
        dueAt: correct ? null : nextDay(at),
        updatedAt: at,
      };
      const mistakes = [...envelope.mistakes];
      mistakes[index] = updated;
      write({ ...envelope, mistakes });
      return cloneMistake(updated);
    },
  };
}
