import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AttemptRecord, ProgressResponse } from "../../shared/attempts";
import { ApiError, attemptApi, practiceApi } from "../api/client";
import {
  syncAttemptRecords,
  type AttemptSyncResult,
} from "../practice/attempt-sync";
import {
  createDevicePracticeRecordStore,
  parseDevicePracticeRecord,
  sortDevicePracticeRecords,
  type DevicePracticeRecord,
  type DevicePracticeRecordStore,
  type DeviceRecordStorage,
} from "../practice/device-records";

const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export interface DeviceProgressSummary {
  attempts: number;
  correct: number;
  total: number;
  accuracy: number | null;
  latestSubmittedAt: string | null;
}

export type PracticeTitleMap = Readonly<Record<string, string>>;
export type PracticeTitleLoader = (
  signal?: AbortSignal,
) => Promise<PracticeTitleMap>;
export type AttemptSyncLoader = (
  records: readonly DevicePracticeRecord[],
  signal?: AbortSignal,
) => Promise<AttemptSyncResult>;
export type CloudProgressLoader = (
  signal?: AbortSignal,
) => Promise<ProgressResponse>;

export interface UseAttemptHistoryOptions {
  storage?: DeviceRecordStorage;
  loadPracticeTitles?: PracticeTitleLoader;
  syncAttempts?: AttemptSyncLoader;
  loadCloudProgress?: CloudProgressLoader;
}

export type AttemptHistorySyncState =
  | "loading"
  | "cloud"
  | "offline"
  | "error";

export interface AttemptHistoryState {
  records: readonly DevicePracticeRecord[];
  titles: PracticeTitleMap;
  cloudProgress: ProgressResponse | null;
  syncState: AttemptHistorySyncState;
  notice: string | null;
  cacheWritable: boolean;
  confirmingClear: boolean;
  cacheCleared: boolean;
  clearError: string | null;
  retry(): void;
  requestClear(): void;
  cancelClear(): void;
  confirmClear(): void;
}

export function summarizeDevicePracticeRecords(
  records: readonly DevicePracticeRecord[],
): DeviceProgressSummary {
  let correct = 0;
  let total = 0;
  let latestSubmittedAt: string | null = null;

  for (const record of records) {
    correct += record.correct;
    total += record.total;
    if (
      latestSubmittedAt === null ||
      Date.parse(record.submitted_at) > Date.parse(latestSubmittedAt)
    ) {
      latestSubmittedAt = record.submitted_at;
    }
  }

  return {
    attempts: records.length,
    correct,
    total,
    accuracy: total === 0 ? null : Math.round((correct / total) * 1_000) / 10,
    latestSubmittedAt,
  };
}

export function formatProgressAccuracy(accuracy: number | null): string {
  if (accuracy === null) {
    return "—";
  }
  return `${Number.isInteger(accuracy) ? accuracy.toFixed(0) : accuracy.toFixed(1)}%`;
}

export function formatPracticeRecordDate(submittedAt: string): string {
  return dateFormatter.format(new Date(submittedAt));
}

async function defaultPracticeTitleLoader(
  signal?: AbortSignal,
): Promise<PracticeTitleMap> {
  const response = await practiceApi.list({ signal });
  return Object.fromEntries(
    response.sets.map((practiceSet) => [practiceSet.set_id, practiceSet.title]),
  );
}

async function defaultAttemptSyncLoader(
  records: readonly DevicePracticeRecord[],
  signal?: AbortSignal,
): Promise<AttemptSyncResult> {
  return syncAttemptRecords(records, {
    import: (imports) => attemptApi.import(imports, { signal }),
    list: (options) => attemptApi.list({ ...options, signal }),
  });
}

function defaultCloudProgressLoader(
  signal?: AbortSignal,
): Promise<ProgressResponse> {
  return attemptApi.progress({ signal });
}

function safeCreateStore(
  storage: DeviceRecordStorage | undefined,
): DevicePracticeRecordStore | null {
  try {
    return createDevicePracticeRecordStore(storage);
  } catch {
    return null;
  }
}

interface DeviceCacheRead {
  records: DevicePracticeRecord[];
  writable: boolean;
}

function safeReadRecords(
  store: DevicePracticeRecordStore | null,
): DeviceCacheRead {
  if (store === null) {
    return { records: [], writable: false };
  }
  try {
    return { records: store.list(), writable: true };
  } catch {
    return { records: [], writable: false };
  }
}

function cloudRecordToDeviceRecord(
  cloud: AttemptRecord,
  local: DevicePracticeRecord | undefined,
): DevicePracticeRecord {
  return parseDevicePracticeRecord({
    practice_id: cloud.practice_id,
    attempt_id: cloud.attempt_id,
    submitted_at: cloud.submitted_at,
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

function mergeCloudProgress(
  current: readonly DevicePracticeRecord[],
  progress: ProgressResponse,
): DevicePracticeRecord[] {
  const merged = new Map(
    current.map((record) => [record.attempt_id, record] as const),
  );
  for (const cloud of progress.recent_attempts) {
    merged.set(
      cloud.attempt_id,
      cloudRecordToDeviceRecord(cloud, merged.get(cloud.attempt_id)),
    );
  }
  return sortDevicePracticeRecords([...merged.values()]);
}

function mergeCurrentCache(
  synchronized: readonly DevicePracticeRecord[],
  current: readonly DevicePracticeRecord[],
): DevicePracticeRecord[] {
  const merged = new Map(
    synchronized.map((record) => [record.attempt_id, record] as const),
  );
  for (const local of current) {
    const cloud = merged.get(local.attempt_id);
    if (cloud === undefined) {
      merged.set(local.attempt_id, local);
      continue;
    }
    merged.set(local.attempt_id, { ...cloud, answers: local.answers });
  }
  return sortDevicePracticeRecords([...merged.values()]);
}

export function useAttemptHistory(
  options: UseAttemptHistoryOptions = {},
): AttemptHistoryState {
  const {
    storage,
    loadPracticeTitles = defaultPracticeTitleLoader,
    syncAttempts = defaultAttemptSyncLoader,
    loadCloudProgress = defaultCloudProgressLoader,
  } = options;
  const recordStore = useMemo(() => safeCreateStore(storage), [storage]);
  const initialRead = useMemo(() => safeReadRecords(recordStore), [recordStore]);
  const [records, setRecords] = useState<DevicePracticeRecord[]>(
    initialRead.records,
  );
  const [titles, setTitles] = useState<PracticeTitleMap>({});
  const [syncState, setSyncState] =
    useState<AttemptHistorySyncState>("loading");
  const [cloudProgress, setCloudProgress] = useState<ProgressResponse | null>(
    null,
  );
  const [cacheWritable, setCacheWritable] = useState(initialRead.writable);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryRevision, setRetryRevision] = useState(0);
  const syncRevisionRef = useRef(0);

  useEffect(() => {
    const syncRevision = ++syncRevisionRef.current;
    const localRead = safeReadRecords(recordStore);
    const localRecords = localRead.records;
    setCacheWritable(localRead.writable);
    setRecords(localRecords);
    setCloudProgress(null);
    setConfirmingClear(false);
    setCacheCleared(false);
    setClearError(null);
    setNotice(
      recordStore !== null && !localRead.writable
        ? "本机缓存暂时不可读取，已保持原样；仍会读取云端记录。"
        : null,
    );

    const controller = new AbortController();
    setSyncState("loading");
    void Promise.allSettled([
      syncAttempts(localRecords, controller.signal),
      loadCloudProgress(controller.signal),
    ]).then(([syncResult, progressResult]) => {
      if (
        controller.signal.aborted ||
        syncRevisionRef.current !== syncRevision
      ) {
        return;
      }

      let nextRecords =
        syncResult.status === "fulfilled"
          ? mergeCurrentCache(syncResult.value.records, localRecords)
          : localRecords;
      if (progressResult.status === "fulfilled") {
        nextRecords = mergeCloudProgress(nextRecords, progressResult.value);
        setCloudProgress(progressResult.value);
      } else {
        setCloudProgress(null);
      }

      if (
        syncResult.status === "fulfilled" &&
        localRead.writable &&
        recordStore !== null
      ) {
        const currentRead = safeReadRecords(recordStore);
        if (currentRead.writable) {
          nextRecords = mergeCurrentCache(nextRecords, currentRead.records);
          try {
            nextRecords = recordStore.replaceAll(nextRecords);
          } catch {
            setCacheWritable(false);
            setNotice("云端记录已读取，但本机缓存写入被浏览器阻止。");
          }
        } else {
          setCacheWritable(false);
          setNotice("本机缓存读取状态已变化，原有内容已保持原样。");
        }
      }
      setRecords(nextRecords);

      if (progressResult.status === "fulfilled") {
        setSyncState("cloud");
        if (progressResult.value.history_truncated) {
          setNotice("记录很多，学习教练已使用最近 1000 次练习作为证据。");
        } else if (syncResult.status === "rejected") {
          setNotice("云端记录已读取；本机待同步记录会在下次重试。");
        }
        return;
      }

      setSyncState(
        progressResult.reason instanceof ApiError ? "error" : "offline",
      );
      if (syncResult.status === "fulfilled") {
        setNotice("练习记录已安全合并，但学习教练暂时无法读取云端摘要。");
      }
    });

    return () => controller.abort();
  }, [loadCloudProgress, recordStore, retryRevision, syncAttempts]);

  useEffect(() => {
    const retryWhenOnline = (): void => {
      setRetryRevision((current) => current + 1);
    };
    window.addEventListener("online", retryWhenOnline);
    return () => window.removeEventListener("online", retryWhenOnline);
  }, []);

  const practiceIds = useMemo(
    () => [...new Set(records.map((record) => record.practice_id))].sort(),
    [records],
  );
  const practiceIdKey = practiceIds.join("\u0000");

  useEffect(() => {
    if (practiceIds.length === 0) {
      setTitles({});
      return;
    }

    const controller = new AbortController();
    void loadPracticeTitles(controller.signal)
      .then((loadedTitles) => {
        if (!controller.signal.aborted) {
          setTitles(loadedTitles);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTitles({});
        }
      });
    return () => controller.abort();
  }, [loadPracticeTitles, practiceIdKey]);

  const retry = useCallback(() => {
    setRetryRevision((current) => current + 1);
  }, []);

  const requestClear = useCallback(() => {
    setClearError(null);
    setConfirmingClear(true);
  }, []);

  const cancelClear = useCallback(() => {
    setConfirmingClear(false);
  }, []);

  const confirmClear = useCallback(() => {
    if (recordStore === null || !cacheWritable) {
      setConfirmingClear(false);
      setClearError("浏览器未开放本机缓存，无法完成清除。");
      return;
    }

    try {
      syncRevisionRef.current += 1;
      recordStore.clear();
      if (cloudProgress === null) {
        setRecords([]);
        setTitles({});
      }
      setSyncState(cloudProgress === null ? "offline" : "cloud");
      setConfirmingClear(false);
      setCacheCleared(true);
      setClearError(null);
    } catch {
      setConfirmingClear(false);
      setClearError("本机缓存未能清除，请检查浏览器存储设置后重试。");
    }
  }, [cacheWritable, cloudProgress, recordStore]);

  return {
    records,
    titles,
    cloudProgress,
    syncState,
    notice,
    cacheWritable,
    confirmingClear,
    cacheCleared,
    clearError,
    retry,
    requestClear,
    cancelClear,
    confirmClear,
  };
}
