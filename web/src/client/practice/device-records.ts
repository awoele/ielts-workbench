import { z } from "zod";

export const DEVICE_PRACTICE_RECORDS_STORAGE_KEY =
  "ielts-workbench.practice-records.v1";
export const DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION = "practice-records.v1";
export const DEVICE_PRACTICE_RECORD_LIMIT = 200;

export type DeviceRecordStorage = Pick<
  Storage,
  "getItem" | "removeItem" | "setItem"
>;

const IdentifierSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => value.trim().length > 0, "Identifier cannot be blank.");

const AnswerValueSchema = z.union([
  z.string().max(50_000),
  z.array(z.string().max(50_000)).max(100),
]);

const AnswersSchema = z
  .record(IdentifierSchema, AnswerValueSchema)
  .refine(
    (answers) => Object.keys(answers).length <= 500,
    "A practice record cannot contain more than 500 answers.",
  );

export const DeviceQuestionResultSchema = z.strictObject({
  question_id: IdentifierSchema,
  correct: z.boolean(),
});

export const DevicePracticeRecordSchema = z
  .strictObject({
    practice_id: IdentifierSchema,
    attempt_id: IdentifierSchema,
    submitted_at: z.iso.datetime({ offset: true }),
    answers: AnswersSchema,
    question_results: z.array(DeviceQuestionResultSchema).max(500),
    correct: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  })
  .superRefine((record, context) => {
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

    const questionIds = new Set<string>();
    let correctResults = 0;
    for (const [index, result] of record.question_results.entries()) {
      if (questionIds.has(result.question_id)) {
        context.addIssue({
          code: "custom",
          path: ["question_results", index, "question_id"],
          message: "Question result ids must be unique within an attempt.",
        });
      }
      questionIds.add(result.question_id);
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
  });

const StoredPracticeRecordsSchema = z.strictObject({
  schema_version: z.literal(DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION),
  records: z.array(DevicePracticeRecordSchema).max(DEVICE_PRACTICE_RECORD_LIMIT),
});

export type DeviceQuestionResult = z.infer<typeof DeviceQuestionResultSchema>;
export type DevicePracticeRecord = z.infer<typeof DevicePracticeRecordSchema>;

export interface DevicePracticeRecordStore {
  save(record: DevicePracticeRecord): DevicePracticeRecord;
  list(): DevicePracticeRecord[];
  get(attemptId: string): DevicePracticeRecord | null;
  clear(): void;
}

function defaultDeviceStorage(): Storage {
  if (typeof window === "undefined") {
    throw new Error("Device practice records require browser storage.");
  }
  return window.localStorage;
}

function sortByMostRecent(
  records: readonly DevicePracticeRecord[],
): DevicePracticeRecord[] {
  return [...records].sort((left, right) => {
    const timeDifference =
      Date.parse(right.submitted_at) - Date.parse(left.submitted_at);
    if (timeDifference !== 0) {
      return timeDifference;
    }
    return right.attempt_id.localeCompare(left.attempt_id);
  });
}

function readRecords(storage: DeviceRecordStorage): DevicePracticeRecord[] {
  let serialized: string | null;
  try {
    serialized = storage.getItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY);
  } catch {
    return [];
  }

  if (serialized === null) {
    return [];
  }

  try {
    const decoded: unknown = JSON.parse(serialized);
    const parsed = StoredPracticeRecordsSchema.safeParse(decoded);
    return parsed.success ? sortByMostRecent(parsed.data.records) : [];
  } catch {
    return [];
  }
}

export function parseDevicePracticeRecord(
  input: unknown,
): DevicePracticeRecord {
  return DevicePracticeRecordSchema.parse(input);
}

export function createDevicePracticeRecordStore(
  storage: DeviceRecordStorage = defaultDeviceStorage(),
): DevicePracticeRecordStore {
  return {
    save(input) {
      const record = parseDevicePracticeRecord(input);
      const records = readRecords(storage).filter(
        (existing) => existing.attempt_id !== record.attempt_id,
      );
      const nextRecords = sortByMostRecent([record, ...records]).slice(
        0,
        DEVICE_PRACTICE_RECORD_LIMIT,
      );

      storage.setItem(
        DEVICE_PRACTICE_RECORDS_STORAGE_KEY,
        JSON.stringify({
          schema_version: DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
          records: nextRecords,
        }),
      );
      return record;
    },

    list() {
      return readRecords(storage);
    },

    get(attemptId) {
      return (
        readRecords(storage).find(
          (record) => record.attempt_id === attemptId,
        ) ?? null
      );
    },

    clear() {
      storage.removeItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY);
    },
  };
}
