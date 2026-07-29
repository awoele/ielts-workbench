import { useEffect, useMemo, useRef, useState } from "react";

import type { AttemptRecord, ProgressResponse } from "../../shared/attempts";
import { ApiError, attemptApi, practiceApi } from "../api/client";
import { practicePath } from "../app/router";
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

const RECENT_ATTEMPT_LIMIT = 20;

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

export interface ProgressPageProps {
  storage?: DeviceRecordStorage;
  loadPracticeTitles?: PracticeTitleLoader;
  syncAttempts?: AttemptSyncLoader;
  loadCloudProgress?: CloudProgressLoader;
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
    // An unreadable blob may still contain answer-rich history from a newer
    // schema. Never overwrite or clear it merely because this version cannot
    // decode it.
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

function fallbackPracticeTitle(practiceId: string): string {
  return practiceId.startsWith("own-material-")
    ? "自有材料练习"
    : "练习记录";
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
    merged.set(local.attempt_id, {
      ...cloud,
      // Compact cloud records deliberately omit learner answers. Preserve the
      // newest device copy while keeping the server's marking provenance.
      answers: local.answers,
    });
  }
  return sortDevicePracticeRecords([...merged.values()]);
}

type SyncState = "loading" | "cloud" | "offline" | "error";

export function ProgressPage({
  storage,
  loadPracticeTitles = defaultPracticeTitleLoader,
  syncAttempts = defaultAttemptSyncLoader,
  loadCloudProgress = defaultCloudProgressLoader,
}: ProgressPageProps) {
  const recordStore = useMemo(() => safeCreateStore(storage), [storage]);
  const [records, setRecords] = useState<DevicePracticeRecord[]>(() =>
    safeReadRecords(recordStore).records,
  );
  const [titles, setTitles] = useState<PracticeTitleMap>({});
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [cloudProgress, setCloudProgress] = useState<ProgressResponse | null>(
    null,
  );
  const [cacheWritable, setCacheWritable] = useState(
    () => safeReadRecords(recordStore).writable,
  );
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [retryRevision, setRetryRevision] = useState(0);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmClearRef = useRef<HTMLButtonElement>(null);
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
    setSyncNotice(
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

      // A rejected import means some local-only attempts are still not in the
      // ledger. Show cloud evidence in memory, but never rewrite/truncate the
      // durable cache until the import and list pipeline has completed.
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
            setSyncNotice("云端记录已读取，但本机缓存写入被浏览器阻止。");
          }
        } else {
          setCacheWritable(false);
          setSyncNotice("本机缓存读取状态已变化，原有内容已保持原样。");
        }
      }
      setRecords(nextRecords);

      if (progressResult.status === "fulfilled") {
        setSyncState("cloud");
        if (progressResult.value.history_truncated) {
          setSyncNotice("记录很多，学习教练已使用最近 1000 次练习作为证据。");
        } else if (syncResult.status === "rejected") {
          setSyncNotice("云端记录已读取；本机待同步记录会在下次重试。");
        }
        return;
      }

      const failure = progressResult.reason;
      setSyncState(failure instanceof ApiError ? "error" : "offline");
      if (syncResult.status === "fulfilled") {
        setSyncNotice("练习记录已安全合并，但学习教练暂时无法读取云端摘要。");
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

  useEffect(() => {
    if (confirmingClear) {
      confirmClearRef.current?.focus();
    }
  }, [confirmingClear]);

  const deviceSummary = useMemo(
    () => summarizeDevicePracticeRecords(records),
    [records],
  );
  const summary: DeviceProgressSummary =
    cloudProgress === null
      ? deviceSummary
      : {
          attempts: cloudProgress.summary.attempt_count,
          correct: cloudProgress.summary.correct,
          total: cloudProgress.summary.total,
          accuracy: cloudProgress.summary.accuracy_percent,
          latestSubmittedAt: deviceSummary.latestSubmittedAt,
        };
  const recentRecords = records.slice(0, RECENT_ATTEMPT_LIMIT);

  function cancelClear(): void {
    setConfirmingClear(false);
    window.requestAnimationFrame(() => clearTriggerRef.current?.focus());
  }

  function clearRecords(): void {
    if (recordStore === null || !cacheWritable) {
      setConfirmingClear(false);
      setClearError("浏览器未开放本机缓存，无法完成清除。");
      return;
    }

    try {
      // Invalidate an in-flight merge before removing the cache so its stale
      // completion cannot silently repopulate the browser.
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
      window.requestAnimationFrame(() => clearTriggerRef.current?.focus());
    }
  }

  const syncCopy =
    syncState === "cloud"
      ? "私有云记录已确认，可在已登录设备间合并。"
      : syncState === "loading"
        ? "正在合并本机缓存与私有云记录。"
        : syncState === "offline"
          ? "网络不可用，当前显示本机缓存；恢复联网后会自动重试。"
          : "云端同步未完成，当前显示安全保留的本机记录。";

  return (
    <div className="page page--progress">
      <header className="progress-header">
        <h1>学习记录</h1>
        <div className="progress-header__status">
          <p data-sync-state={syncState} aria-live="polite">
            {syncCopy}
          </p>
          {syncNotice === null ? null : <p>{syncNotice}</p>}
          {syncState === "offline" || syncState === "error" ? (
            <button
              className="progress-retry"
              type="button"
              onClick={() => setRetryRevision((current) => current + 1)}
            >
              重试
            </button>
          ) : null}
        </div>
      </header>

      <section className="progress-ledger" aria-label="学习进度摘要">
        <dl>
          <div>
            <dt>练习次数</dt>
            <dd aria-label={`练习次数 ${summary.attempts}`}>
              {summary.attempts}
              <small>次</small>
            </dd>
          </div>
          <div>
            <dt>累计答对</dt>
            <dd aria-label={`累计答对 ${summary.correct} 题，共 ${summary.total} 题`}>
              {summary.correct} / {summary.total}
            </dd>
          </div>
          <div>
            <dt>累计正确率</dt>
            <dd aria-label={`累计正确率 ${formatProgressAccuracy(summary.accuracy)}`}>
              {formatProgressAccuracy(summary.accuracy)}
            </dd>
          </div>
          <div>
            <dt>最近练习</dt>
            <dd className="progress-ledger__date">
              {summary.latestSubmittedAt === null ? (
                "—"
              ) : (
                <time dateTime={summary.latestSubmittedAt}>
                  {formatPracticeRecordDate(summary.latestSubmittedAt)}
                </time>
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className="progress-coach" aria-labelledby="study-coach-title">
        <header className="progress-coach__header">
          <p>STUDY COACH</p>
          <h2 id="study-coach-title">学习教练</h2>
        </header>
        {cloudProgress === null ? (
          <div className="progress-coach__offline">
            <h3>结论</h3>
            <p>
              {syncState === "loading"
                ? "正在读取练习证据。"
                : "云端证据暂不可用，先保留本机记录，不据此判断薄弱项。"}
            </p>
          </div>
        ) : (
          <div className="progress-coach__grid">
            <section>
              <h3>结论</h3>
              <p>{cloudProgress.coach.conclusion}</p>
            </section>
            <section>
              <h3>证据</h3>
              <ul>
                {cloudProgress.coach.evidence.map((evidence) => (
                  <li key={evidence}>{evidence}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3>怎么改</h3>
              <ol>
                {cloudProgress.coach.priorities.slice(0, 3).map((priority) => (
                  <li key={priority}>{priority}</li>
                ))}
              </ol>
            </section>
            <section>
              <h3>下一练</h3>
              {cloudProgress.coach.next_session === null ? (
                <p>先完成一次诊断练习。</p>
              ) : (
                <>
                  <a
                    className="progress-coach__next-title"
                    href={practicePath(
                      `direct:${cloudProgress.coach.next_session.practice_id}`,
                    )}
                  >
                    {cloudProgress.coach.next_session.title}
                  </a>
                  <p>
                    {cloudProgress.coach.next_session.duration_minutes} 分钟 · {cloudProgress.coach.next_session.completion_condition}
                  </p>
                </>
              )}
            </section>
          </div>
        )}
      </section>

      {cacheCleared ? (
        <p className="progress-cache-cleared" role="status">
          本机缓存已清除，云端记录未删除。
        </p>
      ) : null}

      {records.length === 0 && syncState !== "loading" ? (
        <section className="progress-empty" role="status">
          <p className="status-signal">还没有作答记录</p>
          <p>完成一套练习后，结果会显示在这里。</p>
        </section>
      ) : records.length > 0 ? (
        <>
          <section className="progress-history" aria-labelledby="recent-attempts-title">
            <header className="progress-history__header">
              <h2 id="recent-attempts-title">最近练习</h2>
              <p>
                显示 {recentRecords.length} / {summary.attempts}
              </p>
            </header>

            <ol className="progress-attempts">
              {recentRecords.map((record) => {
                const recordAccuracy =
                  record.total === 0
                    ? null
                    : Math.round((record.correct / record.total) * 1_000) / 10;
                const title = record.title ?? titles[record.practice_id];
                return (
                  <li key={record.attempt_id}>
                    <div className="progress-attempts__title">
                      <h3>
                        {title ?? fallbackPracticeTitle(record.practice_id)}
                      </h3>
                      {title === undefined || title === null ? (
                        <p>{record.practice_id}</p>
                      ) : null}
                    </div>
                    <div className="progress-attempts__score">
                      <strong>
                        {record.correct} / {record.total}
                      </strong>
                      <span>{formatProgressAccuracy(recordAccuracy)}</span>
                    </div>
                    <time dateTime={record.submitted_at}>
                      {formatPracticeRecordDate(record.submitted_at)}
                    </time>
                  </li>
                );
              })}
            </ol>
          </section>

          {recordStore === null || !cacheWritable ? null : (
            <section className="progress-danger-zone" aria-labelledby="progress-clear-title">
            <div>
              <h2 id="progress-clear-title">本机缓存</h2>
              <p>
                云端只保留分数与逐题正误；答题原文只在本机，清除后无法找回。
              </p>
            </div>

            {clearError !== null ? (
              <p className="progress-clear-error" role="alert">
                {clearError}
              </p>
            ) : null}

            {confirmingClear ? (
              <div
                className="progress-clear-confirmation"
                role="alertdialog"
                aria-labelledby="progress-clear-confirm-title"
                aria-describedby="progress-clear-confirm-description"
              >
                <h3 id="progress-clear-confirm-title">确认清除缓存？</h3>
                <p id="progress-clear-confirm-description">
                  当前浏览器缓存的 {records.length} 次练习记录及答题原文将永久删除。私有云记录仍会保留，但无法恢复这些原文。
                </p>
                <div>
                  <button
                    ref={confirmClearRef}
                    className="button button--danger"
                    type="button"
                    onClick={clearRecords}
                  >
                    确认清除本机缓存
                  </button>
                  <button className="button button--quiet" type="button" onClick={cancelClear}>
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={clearTriggerRef}
                className="button button--danger"
                type="button"
                onClick={() => {
                  setClearError(null);
                  setConfirmingClear(true);
                }}
              >
                清除本机缓存
              </button>
            )}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
