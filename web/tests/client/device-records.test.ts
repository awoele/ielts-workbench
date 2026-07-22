import { describe, expect, it } from "vitest";

import {
  createDevicePracticeRecordStore,
  DEVICE_PRACTICE_RECORD_LIMIT,
  DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
  DEVICE_PRACTICE_RECORDS_STORAGE_KEY,
  type DevicePracticeRecord,
} from "../../src/client/practice/device-records";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function practiceRecord(
  overrides: Partial<DevicePracticeRecord> = {},
): DevicePracticeRecord {
  return {
    practice_id: "synthetic.academic.reading.short.v1",
    attempt_id: "attempt-01",
    submitted_at: "2026-07-22T10:00:00.000Z",
    answers: {
      q1: "A",
      q2: ["B", "C"],
    },
    question_results: [
      { question_id: "q1", correct: true },
      { question_id: "q2", correct: false },
    ],
    correct: 1,
    total: 2,
    ...overrides,
  };
}

describe("device practice records", () => {
  it("saves, retrieves, and lists attempts by most recent submission", () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);

    records.save(
      practiceRecord({
        attempt_id: "attempt-middle",
        submitted_at: "2026-07-22T11:00:00.000Z",
      }),
    );
    records.save(
      practiceRecord({
        attempt_id: "attempt-oldest",
        submitted_at: "2026-07-22T09:00:00.000Z",
      }),
    );
    records.save(
      practiceRecord({
        attempt_id: "attempt-newest",
        submitted_at: "2026-07-22T12:00:00.000Z",
      }),
    );

    expect(records.list().map((record) => record.attempt_id)).toEqual([
      "attempt-newest",
      "attempt-middle",
      "attempt-oldest",
    ]);
    expect(records.get("attempt-middle")?.answers).toEqual({
      q1: "A",
      q2: ["B", "C"],
    });
    expect(records.get("missing-attempt")).toBeNull();

    const stored = JSON.parse(
      storage.getItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY)!,
    ) as Record<string, unknown>;
    expect(stored.schema_version).toBe(
      DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
    );
  });

  it("replaces an existing attempt id instead of duplicating it", () => {
    const records = createDevicePracticeRecordStore(new MemoryStorage());
    records.save(practiceRecord());
    records.save(
      practiceRecord({
        submitted_at: "2026-07-22T13:00:00.000Z",
        answers: { q1: "D", q2: "C" },
        question_results: [
          { question_id: "q1", correct: true },
          { question_id: "q2", correct: true },
        ],
        correct: 2,
      }),
    );

    expect(records.list()).toHaveLength(1);
    expect(records.get("attempt-01")).toMatchObject({
      submitted_at: "2026-07-22T13:00:00.000Z",
      answers: { q1: "D", q2: "C" },
      correct: 2,
    });
  });

  it("retains only the 200 most recent attempts", () => {
    const records = createDevicePracticeRecordStore(new MemoryStorage());

    for (let index = 0; index < DEVICE_PRACTICE_RECORD_LIMIT + 5; index += 1) {
      records.save(
        practiceRecord({
          attempt_id: `attempt-${String(index).padStart(3, "0")}`,
          submitted_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
        }),
      );
    }

    const retained = records.list();
    expect(retained).toHaveLength(DEVICE_PRACTICE_RECORD_LIMIT);
    expect(retained[0]?.attempt_id).toBe("attempt-204");
    expect(retained.at(-1)?.attempt_id).toBe("attempt-005");
    expect(records.get("attempt-004")).toBeNull();
  });

  it.each([
    ["invalid JSON", "{"],
    [
      "a different schema version",
      JSON.stringify({ schema_version: "practice-records.v0", records: [] }),
    ],
    [
      "unknown envelope fields",
      JSON.stringify({
        schema_version: DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
        records: [],
        token: "must-not-be-read",
      }),
    ],
    [
      "an inconsistent record",
      JSON.stringify({
        schema_version: DEVICE_PRACTICE_RECORDS_SCHEMA_VERSION,
        records: [practiceRecord({ correct: 2 })],
      }),
    ],
  ])("falls back to an empty list for %s", (_label, serialized) => {
    const storage = new MemoryStorage();
    storage.setItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY, serialized);
    const records = createDevicePracticeRecordStore(storage);

    expect(records.list()).toEqual([]);
    expect(records.get("attempt-01")).toBeNull();
  });

  it("rejects unknown or inconsistent fields before writing", () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);

    expect(() =>
      records.save({
        ...practiceRecord(),
        access_phrase: "must-never-be-stored",
      } as DevicePracticeRecord),
    ).toThrow();
    expect(() =>
      records.save(
        practiceRecord({
          total: 3,
        }),
      ),
    ).toThrow();
    expect(() =>
      records.save(
        practiceRecord({
          submitted_at: "not-a-date",
        }),
      ),
    ).toThrow();

    expect(storage.getItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY)).toBeNull();
  });

  it("clears only its versioned key", () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);
    storage.setItem("another-application.session", "keep-me");
    records.save(practiceRecord());

    records.clear();

    expect(storage.getItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem("another-application.session")).toBe("keep-me");
  });

  it("keeps separate browser storage instances isolated", () => {
    const firstDevice = createDevicePracticeRecordStore(new MemoryStorage());
    const secondDevice = createDevicePracticeRecordStore(new MemoryStorage());

    firstDevice.save(practiceRecord());

    expect(firstDevice.list()).toHaveLength(1);
    expect(secondDevice.list()).toEqual([]);
  });

  it("treats an unavailable storage read as an empty device history", () => {
    const unavailableStorage = {
      getItem(): string | null {
        throw new DOMException("Storage unavailable", "SecurityError");
      },
      removeItem(): void {},
      setItem(): void {},
    };
    const records = createDevicePracticeRecordStore(unavailableStorage);

    expect(records.list()).toEqual([]);
  });
});
