import {
  AttemptIdentifierSchema,
  type AttemptImportRecord,
  type AttemptListResponse,
  type AttemptRecord,
} from "../../shared/attempts";
import { ApiError } from "../api/client";

import {
  parseDevicePracticeRecord,
  sortDevicePracticeRecords,
  type DevicePracticeRecord,
} from "./device-records";

const IMPORT_BATCH_SIZE = 25;
const LIST_PAGE_SIZE = 100;

export interface AttemptSyncApi {
  import(records: readonly AttemptImportRecord[]): Promise<{
    records: AttemptRecord[];
    sync_sequence: number;
  }>;
  list(options?: {
    after?: number;
    limit?: number;
  }): Promise<AttemptListResponse>;
}

export interface AttemptSyncResult {
  records: DevicePracticeRecord[];
  syncSequence: number;
}

function localMarkingMode(
  record: DevicePracticeRecord,
): "legacy_device" | "self_marked" {
  if (record.marking_mode === "self_marked") {
    return "self_marked";
  }
  return record.practice_id.startsWith("own-material-")
    ? "self_marked"
    : "legacy_device";
}

export function toAttemptImportRecord(
  record: DevicePracticeRecord,
): AttemptImportRecord {
  return {
    attempt_id: record.attempt_id,
    practice_id: record.practice_id,
    title: record.title ?? null,
    skill: record.skill ?? null,
    marking_mode: localMarkingMode(record),
    submitted_at: record.submitted_at,
    correct: record.correct,
    total: record.total,
    question_results: record.question_results.map((result) => ({
      question_id: result.question_id,
      task_type: result.task_type ?? null,
      correct: result.correct,
    })),
  };
}

function toDeviceRecord(
  cloud: AttemptRecord,
  local: DevicePracticeRecord | undefined,
): DevicePracticeRecord {
  return parseDevicePracticeRecord({
    practice_id: cloud.practice_id,
    attempt_id: cloud.attempt_id,
    submitted_at: cloud.submitted_at,
    // Answers are never present in the compact cloud ledger. Preserve the
    // private device copy when one exists; otherwise cache only score evidence.
    answers: local?.answers ?? {},
    question_results: cloud.question_results.map((result) => ({
      question_id: result.question_id,
      task_type: result.task_type,
      correct: result.correct,
    })),
    correct: cloud.correct,
    total: cloud.total,
    title: cloud.title,
    skill: cloud.skill,
    marking_mode: cloud.marking_mode,
    received_at: cloud.received_at,
    server_sequence: cloud.server_sequence,
  });
}

function conflictAttemptId(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== "attempt_id_conflict") {
    return null;
  }
  const parsed = AttemptIdentifierSchema.safeParse(error.fields?.attempt_id);
  return parsed.success ? parsed.data : null;
}

async function importBatchWithoutConflicts(
  batch: readonly AttemptImportRecord[],
  api: AttemptSyncApi,
): Promise<number> {
  let pending = [...batch];

  while (pending.length > 0) {
    try {
      const response = await api.import(pending);
      return response.sync_sequence;
    } catch (error) {
      const attemptId = conflictAttemptId(error);
      if (
        attemptId === null ||
        !pending.some((record) => record.attempt_id === attemptId)
      ) {
        throw error;
      }

      // This immutable identity already belongs to different cloud content.
      // Quarantine only that local record, then continue with the remaining
      // batch and the cloud read.
      pending = pending.filter((record) => record.attempt_id !== attemptId);
    }
  }

  return 0;
}

async function importLocalRecords(
  localRecords: readonly DevicePracticeRecord[],
  api: AttemptSyncApi,
): Promise<number> {
  const importable = localRecords
    .filter(
      (record) =>
        record.marking_mode !== "server_marked" &&
        record.server_sequence === undefined,
    )
    .map(toAttemptImportRecord);
  let syncSequence = 0;

  for (let index = 0; index < importable.length; index += IMPORT_BATCH_SIZE) {
    const batchSequence = await importBatchWithoutConflicts(
      importable.slice(index, index + IMPORT_BATCH_SIZE),
      api,
    );
    syncSequence = Math.max(syncSequence, batchSequence);
  }

  return syncSequence;
}

async function listCloudRecords(
  api: AttemptSyncApi,
): Promise<{ records: AttemptRecord[]; syncSequence: number }> {
  const records: AttemptRecord[] = [];
  let after = 0;
  let syncSequence = 0;

  for (;;) {
    const response = await api.list({ after, limit: LIST_PAGE_SIZE });
    records.push(...response.records);
    syncSequence = Math.max(syncSequence, response.sync_sequence);

    if (!response.has_more) {
      return { records, syncSequence };
    }
    if (response.next_after <= after) {
      throw new Error("Attempt pagination did not advance.");
    }
    after = response.next_after;
  }
}

export async function syncAttemptRecords(
  localRecords: readonly DevicePracticeRecord[],
  api: AttemptSyncApi,
): Promise<AttemptSyncResult> {
  const importSequence = await importLocalRecords(localRecords, api);
  const cloud = await listCloudRecords(api);
  const merged = new Map(
    localRecords.map((record) => [record.attempt_id, record] as const),
  );

  // Cloud evidence wins by identity even when a device clock is ahead. This
  // preserves trusted marking provenance without relying on submitted_at.
  for (const record of cloud.records) {
    merged.set(record.attempt_id, toDeviceRecord(record, merged.get(record.attempt_id)));
  }

  return {
    records: sortDevicePracticeRecords([...merged.values()]),
    syncSequence: Math.max(importSequence, cloud.syncSequence),
  };
}
