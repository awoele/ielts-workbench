import { describe, expect, it, vi } from "vitest";

import type {
  AttemptImportRecord,
  AttemptListResponse,
  AttemptRecord,
} from "../../src/shared/attempts";
import {
  syncAttemptRecords,
  type AttemptSyncApi,
} from "../../src/client/practice/attempt-sync";
import { ApiError } from "../../src/client/api/client";
import {
  createDevicePracticeRecordStore,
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
    return [...this.values.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function localRecord(
  attemptId: string,
  submittedAt: string,
  correct = 1,
): DevicePracticeRecord {
  return {
    practice_id: `practice-${attemptId}`,
    attempt_id: attemptId,
    submitted_at: submittedAt,
    answers: { q1: "A", q2: "B" },
    question_results: [
      { question_id: "q1", correct: correct >= 1 },
      { question_id: "q2", correct: correct >= 2 },
    ],
    correct,
    total: 2,
  };
}

function cloudRecord(
  attemptId: string,
  submittedAt: string,
  correct = 1,
  sequence = 1,
): AttemptRecord {
  return {
    attempt_id: attemptId,
    practice_id: `practice-${attemptId}`,
    title: `Title ${attemptId}`,
    skill: "reading",
    marking_mode: "server_marked",
    submitted_at: submittedAt,
    received_at: "2026-07-29T10:00:00.000Z",
    server_sequence: sequence,
    correct,
    total: 2,
    question_results: [
      { question_id: "q1", task_type: "multiple_choice", correct: correct >= 1 },
      { question_id: "q2", task_type: "multiple_choice", correct: correct >= 2 },
    ],
  };
}

function fakeApi(records: AttemptRecord[]): AttemptSyncApi {
  return {
    import: vi.fn(async (imports: readonly AttemptImportRecord[]) => ({
      records: imports.map((record, index) => ({
        ...record,
        received_at: "2026-07-29T10:00:00.000Z",
        server_sequence: records.length + index + 1,
      })),
      sync_sequence: records.length + imports.length,
    })),
    list: vi.fn(async () => ({
      schema_version: "attempt-list.v1",
      records,
      next_after: records.at(-1)?.server_sequence ?? 0,
      has_more: false,
      sync_sequence: records.at(-1)?.server_sequence ?? 0,
    }) as AttemptListResponse),
  };
}

describe("attempt synchronization", () => {
  it("returns a deduplicated local/cloud union and lets cloud identity beat a skewed clock", async () => {
    const local = [
      localRecord("local-only", "2026-07-29T09:00:00.000Z"),
      localRecord("shared", "2099-01-01T00:00:00.000Z", 2),
    ];
    const cloud = [
      cloudRecord("cloud-only", "2026-07-28T09:00:00.000Z", 2, 1),
      cloudRecord("shared", "2026-07-01T09:00:00.000Z", 0, 2),
    ];
    const api = fakeApi(cloud);

    const result = await syncAttemptRecords(local, api);

    expect(result.records.map((record) => record.attempt_id).sort()).toEqual([
      "cloud-only",
      "local-only",
      "shared",
    ]);
    expect(result.records.find((record) => record.attempt_id === "shared")).toMatchObject({
      submitted_at: "2026-07-01T09:00:00.000Z",
      correct: 0,
      marking_mode: "server_marked",
      answers: { q1: "A", q2: "B" },
    });
    expect(api.import).toHaveBeenCalledOnce();
  });

  it("keeps local evidence untouched after an offline failure and retries on the next call", async () => {
    const local = [localRecord("pending", "2026-07-29T09:00:00.000Z")];
    let online = false;
    const api = fakeApi([]);
    vi.mocked(api.import).mockImplementation(async (records) => {
      if (!online) {
        throw new TypeError("offline");
      }
      return { records: [], sync_sequence: records.length };
    });

    await expect(syncAttemptRecords(local, api)).rejects.toThrow("offline");
    expect(local).toEqual([localRecord("pending", "2026-07-29T09:00:00.000Z")]);
    expect(api.list).not.toHaveBeenCalled();

    online = true;
    await expect(syncAttemptRecords(local, api)).resolves.toMatchObject({
      records: local,
    });
    expect(api.import).toHaveBeenCalledTimes(2);
  });

  it("quarantines a conflicting local attempt and still imports the rest and reads cloud", async () => {
    const local = [
      localRecord("poison", "2026-07-29T09:00:00.000Z", 0),
      localRecord("healthy", "2026-07-29T08:00:00.000Z", 2),
    ];
    const api = fakeApi([
      cloudRecord("poison", "2026-07-28T09:00:00.000Z", 1, 4),
    ]);
    vi.mocked(api.import).mockImplementation(async (records) => {
      if (records.some((record) => record.attempt_id === "poison")) {
        throw new ApiError(
          409,
          "attempt_id_conflict",
          "Attempt id already belongs to different content.",
          { attempt_id: "poison" },
        );
      }
      return { records: [], sync_sequence: 5 };
    });

    const result = await syncAttemptRecords(local, api);

    expect(api.import).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.import).mock.calls[1]?.[0]).toEqual([
      expect.objectContaining({ attempt_id: "healthy" }),
    ]);
    expect(api.list).toHaveBeenCalledOnce();
    expect(result.records.find((record) => record.attempt_id === "poison"))
      .toMatchObject({ correct: 1, server_sequence: 4 });
    expect(result.records.some((record) => record.attempt_id === "healthy"))
      .toBe(true);
    expect(result.syncSequence).toBe(5);
  });

  it("sorts cloud receipt order before local submitted clocks", async () => {
    const local = [
      localRecord("local-newest-clock", "2099-01-01T00:00:00.000Z"),
      {
        ...localRecord("received-old", "2100-01-01T00:00:00.000Z"),
        received_at: "2026-07-29T08:00:00.000Z",
      },
      {
        ...localRecord("received-new", "2000-01-01T00:00:00.000Z"),
        received_at: "2026-07-29T09:00:00.000Z",
      },
    ];
    const cloud = [
      cloudRecord("cloud-first", "2098-01-01T00:00:00.000Z", 1, 1),
      cloudRecord("cloud-latest", "2000-01-01T00:00:00.000Z", 1, 2),
    ];

    const result = await syncAttemptRecords(local, fakeApi(cloud));

    expect(result.records.map((record) => record.attempt_id)).toEqual([
      "cloud-latest",
      "cloud-first",
      "received-new",
      "received-old",
      "local-newest-clock",
    ]);
  });

  it("refreshes the device cache with cloud records without uploading server-marked cache entries", async () => {
    const storage = new MemoryStorage();
    const store = createDevicePracticeRecordStore(storage);
    store.save(localRecord("local", "2026-07-29T09:00:00.000Z"));
    store.save({
      ...localRecord("already-cloud", "2026-07-28T09:00:00.000Z"),
      marking_mode: "server_marked",
    });
    const api = fakeApi([
      cloudRecord("already-cloud", "2026-07-28T09:00:00.000Z", 2, 1),
      cloudRecord("remote", "2026-07-27T09:00:00.000Z", 1, 2),
    ]);

    const synced = await syncAttemptRecords(store.list(), api);
    store.replaceAll(synced.records);

    expect(store.list().map((record) => record.attempt_id)).toEqual([
      "remote",
      "already-cloud",
      "local",
    ]);
    expect(vi.mocked(api.import).mock.calls[0]?.[0]).toHaveLength(1);
    expect(vi.mocked(api.import).mock.calls[0]?.[0][0]?.attempt_id).toBe("local");
  });
});
