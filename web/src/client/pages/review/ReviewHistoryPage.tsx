import { type MouseEvent, useEffect, useMemo, useRef } from "react";

import { attemptReviewPath, navigate, practicePath } from "../../app/router";
import {
  formatPracticeRecordDate,
  formatProgressAccuracy,
  summarizeDevicePracticeRecords,
  useAttemptHistory,
  type DeviceProgressSummary,
  type UseAttemptHistoryOptions,
} from "../../review/useAttemptHistory";
import { ReviewSectionNav } from "./ReviewSectionNav";

const RECENT_ATTEMPT_LIMIT = 20;

export type ReviewHistoryPageProps = UseAttemptHistoryOptions;

function fallbackPracticeTitle(practiceId: string): string {
  return practiceId.startsWith("own-material-")
    ? "自有材料练习"
    : "练习记录";
}

function openAttempt(event: MouseEvent<HTMLAnchorElement>): void {
  if (
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }
  event.preventDefault();
  navigate(`${event.currentTarget.pathname}${event.currentTarget.search}`);
}

export function ReviewHistoryPage(options: ReviewHistoryPageProps) {
  const history = useAttemptHistory(options);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmClearRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (history.confirmingClear) {
      confirmClearRef.current?.focus();
    }
  }, [history.confirmingClear]);

  useEffect(() => {
    if (history.clearError !== null) {
      clearTriggerRef.current?.focus();
    }
  }, [history.clearError]);

  const deviceSummary = useMemo(
    () => summarizeDevicePracticeRecords(history.records),
    [history.records],
  );
  const summary: DeviceProgressSummary =
    history.cloudProgress === null
      ? deviceSummary
      : {
          attempts: history.cloudProgress.summary.attempt_count,
          correct: history.cloudProgress.summary.correct,
          total: history.cloudProgress.summary.total,
          accuracy: history.cloudProgress.summary.accuracy_percent,
          latestSubmittedAt: deviceSummary.latestSubmittedAt,
        };
  const recentRecords = history.records.slice(0, RECENT_ATTEMPT_LIMIT);
  const syncCopy =
    history.syncState === "cloud"
      ? "私有云记录已确认，可在已登录设备间合并。"
      : history.syncState === "loading"
        ? "正在合并本机缓存与私有云记录。"
        : history.syncState === "offline"
          ? "网络不可用，当前显示本机缓存；恢复联网后会自动重试。"
          : "云端同步未完成，当前显示安全保留的本机记录。";

  return (
    <div className="page page--progress">
      <header className="progress-header">
        <div>
          <p className="eyebrow">REVIEW HISTORY</p>
          <h1>学习记录</h1>
        </div>
        <div className="progress-header__status">
          <p data-sync-state={history.syncState} aria-live="polite">
            {syncCopy}
          </p>
          {history.notice === null ? null : <p>{history.notice}</p>}
          {history.syncState === "offline" ||
          history.syncState === "error" ? (
            <button
              className="progress-retry"
              type="button"
              onClick={history.retry}
            >
              重试
            </button>
          ) : null}
        </div>
      </header>

      <ReviewSectionNav current="history" />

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
            <dd
              aria-label={`累计答对 ${summary.correct} 题，共 ${summary.total} 题`}
            >
              {summary.correct} / {summary.total}
            </dd>
          </div>
          <div>
            <dt>累计正确率</dt>
            <dd
              aria-label={`累计正确率 ${formatProgressAccuracy(summary.accuracy)}`}
            >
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
        {history.cloudProgress === null ? (
          <div className="progress-coach__offline">
            <h3>结论</h3>
            <p>
              {history.syncState === "loading"
                ? "正在读取练习证据。"
                : "云端证据暂不可用，先保留本机记录，不据此判断薄弱项。"}
            </p>
          </div>
        ) : (
          <div className="progress-coach__grid">
            <section>
              <h3>结论</h3>
              <p>{history.cloudProgress.coach.conclusion}</p>
            </section>
            <section>
              <h3>证据</h3>
              <ul>
                {history.cloudProgress.coach.evidence.map((evidence) => (
                  <li key={evidence}>{evidence}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3>怎么改</h3>
              <ol>
                {history.cloudProgress.coach.priorities
                  .slice(0, 3)
                  .map((priority) => <li key={priority}>{priority}</li>)}
              </ol>
            </section>
            <section>
              <h3>下一练</h3>
              {history.cloudProgress.coach.next_session === null ? (
                <p>先完成一次诊断练习。</p>
              ) : (
                <>
                  <a
                    className="progress-coach__next-title"
                    href={practicePath(
                      `direct:${history.cloudProgress.coach.next_session.practice_id}`,
                    )}
                  >
                    {history.cloudProgress.coach.next_session.title}
                  </a>
                  <p>
                    {history.cloudProgress.coach.next_session.duration_minutes} 分钟 · {history.cloudProgress.coach.next_session.completion_condition}
                  </p>
                </>
              )}
            </section>
          </div>
        )}
      </section>

      {history.cacheCleared ? (
        <p className="progress-cache-cleared" role="status">
          本机缓存已清除，云端记录未删除。
        </p>
      ) : null}

      {history.records.length === 0 && history.syncState !== "loading" ? (
        <section className="progress-empty" role="status">
          <p className="status-signal">还没有作答记录</p>
          <p>完成一套练习后，结果会显示在这里。</p>
        </section>
      ) : history.records.length > 0 ? (
        <>
          <section
            className="progress-history"
            aria-labelledby="recent-attempts-title"
          >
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
                const title =
                  record.title ?? history.titles[record.practice_id];
                const displayTitle =
                  title ?? fallbackPracticeTitle(record.practice_id);
                return (
                  <li key={record.attempt_id}>
                    <div className="progress-attempts__title">
                      <h3>
                        <a
                          href={attemptReviewPath(record.attempt_id)}
                          onClick={openAttempt}
                        >
                          {displayTitle}
                        </a>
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

          {!history.cacheWritable ? null : (
            <section
              className="progress-danger-zone"
              aria-labelledby="progress-clear-title"
            >
              <div>
                <h2 id="progress-clear-title">本机缓存</h2>
                <p>
                  云端只保留分数与逐题正误；答题原文只在本机，清除后无法找回。
                </p>
              </div>

              {history.clearError !== null ? (
                <p className="progress-clear-error" role="alert">
                  {history.clearError}
                </p>
              ) : null}

              {history.confirmingClear ? (
                <div
                  className="progress-clear-confirmation"
                  role="alertdialog"
                  aria-labelledby="progress-clear-confirm-title"
                  aria-describedby="progress-clear-confirm-description"
                >
                  <h3 id="progress-clear-confirm-title">确认清除缓存？</h3>
                  <p id="progress-clear-confirm-description">
                    当前浏览器缓存的 {history.records.length} 次练习记录及答题原文将永久删除。私有云记录仍会保留，但无法恢复这些原文。
                  </p>
                  <div>
                    <button
                      ref={confirmClearRef}
                      className="button button--danger"
                      type="button"
                      onClick={history.confirmClear}
                    >
                      确认清除本机缓存
                    </button>
                    <button
                      className="button button--quiet"
                      type="button"
                      onClick={() => {
                        history.cancelClear();
                        window.requestAnimationFrame(() =>
                          clearTriggerRef.current?.focus(),
                        );
                      }}
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  ref={clearTriggerRef}
                  className="button button--danger"
                  type="button"
                  onClick={history.requestClear}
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
