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
  task_type: IdentifierSchema.nullable().optional(),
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
    title: z.string().min(1).max(256).nullable().optional(),
    skill: z
      .enum(["listening", "reading", "writing", "speaking"])
      .nullable()
      .optional(),
    marking_mode: z
      .enum(["server_marked", "legacy_device", "self_marked"])
      .optional(),
    received_at: z.iso.datetime({ offset: true }).optional(),
    server_sequence: z.number().int().positive().optional(),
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
  replaceAll(records: readonly DevicePracticeRecord[]): DevicePracticeRecord[];
  list(): DevicePracticeRecord[];
  get(attemptId: string): DevicePracticeRecord | null;
  clear(): void;
}

export class DevicePracticeRecordsReadError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DevicePracticeRecordsReadError";
  }
}

function defaultDeviceStorage(): Storage {
  if (typeof window === "undefined") {
    throw new Error("Device practice records require browser storage.");
  }
  return window.localStorage;
}

export function sortDevicePracticeRecords(
  records: readonly DevicePracticeRecord[],
): DevicePracticeRecord[] {
  return [...records].sort((left, right) => {
    if (
      left.server_sequence !== undefined &&
      right.server_sequence !== undefined &&
      left.server_sequence !== right.server_sequence
    ) {
      return right.server_sequence - left.server_sequence;
    }
    if (left.server_sequence !== undefined) {
      return -1;
    }
    if (right.server_sequence !== undefined) {
      return 1;
    }

    if (
      left.received_at !== undefined &&
      right.received_at !== undefined
    ) {
      const receivedDifference =
        Date.parse(right.received_at) - Date.parse(left.received_at);
      if (receivedDifference !== 0) {
        return receivedDifference;
      }
    }
    if (left.received_at !== undefined) {
      return -1;
    }
    if (right.received_at !== undefined) {
      return 1;
    }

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
  } catch (error) {
    throw new DevicePracticeRecordsReadError(
      "Device practice records are not readable.",
      { cause: error },
    );
  }

  if (serialized === null) {
    return [];
  }

  try {
    const decoded: unknown = JSON.parse(serialized);
    const parsed = StoredPracticeRecordsSchema.safeParse(decoded);
    if (!parsed.success) {
      throw new DevicePracticeRecordsReadError(
        "Stored device practice records do not match the current schema.",
        { cause: parsed.error },
      );
    }
    return sortDevicePracticeRecords(parsed.data.records);
  } catch (error) {
    if (error instanceof DevicePracticeRecordsReadError) {
      throw error;
    }
    throw new DevicePracticeRecordsReadError(
      "Stored device practice records are not valid JSON.",
      { cause: error },
    );
  }
}

function normalizeRecords(
  inputs: readonly DevicePracticeRecord[],
): DevicePracticeRecord[] {
  const deduplicated = new Map<string, DevicePracticeRecord>();
  for (const input of inputs) {
    const record = parseDevicePracticeRecord(input);
    // Later entries intentionally win. Sync callers can therefore place the
    // cloud copy after a stale device copy without comparing device clocks.
    deduplicated.set(record.attempt_id, record);
  }

  const sorted = sortDevicePracticeRecords([...deduplicated.values()]);
  const unconfirmed = sorted.filter(
    (record) => record.server_sequence === undefined,
  );
  const answerRichConfirmed = sorted.filter(
    (record) =>
      record.server_sequence !== undefined &&
      Object.keys(record.answers).length > 0,
  );
  const compactConfirmed = sorted.filter(
    (record) =>
      record.server_sequence !== undefined &&
      Object.keys(record.answers).length === 0,
  );

  // The cap protects browser storage size, but it must never let a compact
  // cloud cache crowd out the only local copy of an unsynced attempt or of
  // learner answer text. Select by durability priority, then restore the
  // normal server-first display order.
  const retained = [
    ...unconfirmed,
    ...answerRichConfirmed,
    ...compactConfirmed,
  ].slice(0, DEVICE_PRACTICE_RECORD_LIMIT);
  return sortDevicePracticeRecords(retained);
}

function writeRecords(
  storage: DeviceRecordStorage,
  records: readonly DevicePracticeRecord[],
): void {
  storage.setItem(
    DEVICE_PRACTICE_RECORDS_STORAGE_KEY,
    JSON.stringify({
      schema_version: DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
      records,
    }),
  );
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
      const nextRecords = normalizeRecords([...records, record]);

      writeRecords(storage, nextRecords);
      return record;
    },

    replaceAll(inputs) {
      const records = normalizeRecords(inputs);
      writeRecords(storage, records);
      return records;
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
