import { useEffect, useMemo, useRef, useState } from "react";

import { practiceApi } from "../api/client";
import { FolioMark } from "../components/FolioMark";
import {
  createDevicePracticeRecordStore,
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

export interface ProgressPageProps {
  storage?: DeviceRecordStorage;
  loadPracticeTitles?: PracticeTitleLoader;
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

function safeCreateStore(
  storage: DeviceRecordStorage | undefined,
): DevicePracticeRecordStore | null {
  try {
    return createDevicePracticeRecordStore(storage);
  } catch {
    return null;
  }
}

function safeListRecords(
  store: DevicePracticeRecordStore | null,
): DevicePracticeRecord[] {
  if (store === null) {
    return [];
  }
  try {
    return store.list();
  } catch {
    return [];
  }
}

function fallbackPracticeTitle(practiceId: string): string {
  return practiceId.startsWith("own-material-")
    ? "自有材料练习"
    : "练习记录";
}

export function ProgressPage({
  storage,
  loadPracticeTitles = defaultPracticeTitleLoader,
}: ProgressPageProps) {
  const recordStore = useMemo(() => safeCreateStore(storage), [storage]);
  const [records, setRecords] = useState<DevicePracticeRecord[]>(() =>
    safeListRecords(recordStore),
  );
  const [titles, setTitles] = useState<PracticeTitleMap>({});
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmClearRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setRecords(safeListRecords(recordStore));
    setConfirmingClear(false);
    setClearError(null);
  }, [recordStore]);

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

  const summary = useMemo(
    () => summarizeDevicePracticeRecords(records),
    [records],
  );
  const recentRecords = records.slice(0, RECENT_ATTEMPT_LIMIT);

  function cancelClear(): void {
    setConfirmingClear(false);
    window.requestAnimationFrame(() => clearTriggerRef.current?.focus());
  }

  function clearRecords(): void {
    if (recordStore === null) {
      setConfirmingClear(false);
      setClearError("浏览器未开放本机记录存储，无法完成清除。");
      return;
    }

    try {
      recordStore.clear();
      setRecords([]);
      setTitles({});
      setConfirmingClear(false);
      setClearError(null);
    } catch {
      setConfirmingClear(false);
      setClearError("本机记录未能清除，请检查浏览器存储设置后重试。");
      window.requestAnimationFrame(() => clearTriggerRef.current?.focus());
    }
  }

  return (
    <div className="page page--progress">
      <header className="page-header progress-opener">
        <FolioMark number="03" label="PROGRESS" evidence="THIS DEVICE" />
        <div className="page-header__copy">
          <p className="eyebrow issue-kicker">Local learning ledger</p>
          <h1>本设备上的每一次真实作答。</h1>
          <p>
            这里只统计当前浏览器保存的练习结果。换浏览器、清除网站数据或更换设备，会得到另一份独立记录。
          </p>
        </div>
      </header>

      <section className="progress-ledger" aria-label="本设备进度摘要">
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
            <dt>客观正确率</dt>
            <dd aria-label={`客观正确率 ${formatProgressAccuracy(summary.accuracy)}`}>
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

      {records.length === 0 ? (
        <section className="progress-empty" role="status">
          <p className="status-signal">本设备还没有作答记录</p>
          <p>完成并核对一套练习后，这里会出现真实的正确数、正确率和最近记录。</p>
        </section>
      ) : (
        <>
          <section className="progress-history" aria-labelledby="recent-attempts-title">
            <header className="progress-history__header">
              <div>
                <p className="eyebrow">Recent attempts</p>
                <h2 id="recent-attempts-title">最近尝试</h2>
              </div>
              <p>
                显示 {recentRecords.length} / {records.length}
              </p>
            </header>

            <ol className="progress-attempts">
              {recentRecords.map((record, index) => {
                const recordAccuracy =
                  record.total === 0
                    ? null
                    : Math.round((record.correct / record.total) * 1_000) / 10;
                return (
                  <li key={record.attempt_id}>
                    <span className="progress-attempts__index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="progress-attempts__title">
                      <h3>
                        {titles[record.practice_id] ??
                          fallbackPracticeTitle(record.practice_id)}
                      </h3>
                      <p>{record.practice_id}</p>
                    </div>
                    <div className="progress-attempts__score">
                      <small>正确</small>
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

          <section className="progress-danger-zone" aria-labelledby="progress-clear-title">
            <div>
              <p className="eyebrow">Device data</p>
              <h2 id="progress-clear-title">清除本机记录</h2>
              <p>只删除当前浏览器中的练习结果，不会删除题库或你选择的本机文件。</p>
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
                <h3 id="progress-clear-confirm-title">确认清除？</h3>
                <p id="progress-clear-confirm-description">
                  将永久删除当前浏览器中的 {records.length} 次练习记录，此操作无法撤销。
                </p>
                <div>
                  <button
                    ref={confirmClearRef}
                    className="button button--danger"
                    type="button"
                    onClick={clearRecords}
                  >
                    确认清除 {records.length} 次记录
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
                清除本机记录
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
