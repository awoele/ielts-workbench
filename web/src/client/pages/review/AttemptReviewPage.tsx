import { type MouseEvent, useMemo } from "react";

import { navigate } from "../../app/router";
import {
  createReviewStore,
  type ReviewStore,
} from "../../review/review-store";
import {
  formatPracticeRecordDate,
  useAttemptHistory,
  type UseAttemptHistoryOptions,
} from "../../review/useAttemptHistory";
import { ReviewSectionNav } from "./ReviewSectionNav";

export interface AttemptReviewPageProps {
  readonly attemptId: string;
  readonly historyOptions?: UseAttemptHistoryOptions;
  readonly reviewStore?: ReviewStore;
}

function openHistory(event: MouseEvent<HTMLAnchorElement>): void {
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
  navigate(event.currentTarget.pathname);
}

function answerText(value: string | string[] | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  return Array.isArray(value) ? value.join(", ") : value;
}

export function AttemptReviewPage({
  attemptId,
  historyOptions,
  reviewStore,
}: AttemptReviewPageProps) {
  const history = useAttemptHistory(historyOptions);
  const attemptMistakes = useMemo(() => {
    try {
      return (reviewStore ?? createReviewStore())
        .listMistakes()
        .filter((item) => item.source.attemptId === attemptId);
    } catch {
      return [];
    }
  }, [attemptId, reviewStore]);
  const record =
    history.records.find((candidate) => candidate.attempt_id === attemptId) ??
    null;

  if (record === null && history.syncState === "loading") {
    return (
      <div className="page page--attempt-review">
        <header className="page-header">
          <div className="page-header__copy">
            <p className="eyebrow">ATTEMPT REVIEW</p>
            <h1>正在读取练习记录</h1>
          </div>
        </header>
        <ReviewSectionNav current="history" />
      </div>
    );
  }

  if (record === null) {
    return (
      <div className="page page--attempt-review">
        <header className="page-header">
          <div className="page-header__copy">
            <p className="eyebrow">ATTEMPT REVIEW</p>
            <h1>没有找到这次练习</h1>
          </div>
        </header>
        <ReviewSectionNav current="history" />
        <a href="/review/history" onClick={openHistory}>
          返回历史记录
        </a>
      </div>
    );
  }

  const title =
    record.title ?? history.titles[record.practice_id] ?? "练习记录";
  const hasDeviceAnswers = Object.keys(record.answers).length > 0;

  return (
    <div className="page page--attempt-review">
      <header className="page-header">
        <div className="page-header__copy">
          <p className="eyebrow">ATTEMPT REVIEW</p>
          <h1>{title}</h1>
        </div>
        <a href="/review/history" onClick={openHistory}>
          返回历史记录
        </a>
      </header>

      <ReviewSectionNav current="history" />

      <section aria-label="本次练习摘要">
        <dl>
          <div>
            <dt>结果</dt>
            <dd>
              {record.correct} / {record.total}
            </dd>
          </div>
          <div>
            <dt>提交时间</dt>
            <dd>
              <time dateTime={record.submitted_at}>
                {formatPracticeRecordDate(record.submitted_at)}
              </time>
            </dd>
          </div>
        </dl>
      </section>

      {!hasDeviceAnswers ? (
        <p role="status">此设备没有保存作答原文</p>
      ) : null}

      <section aria-labelledby="attempt-question-results-title">
        <h2 id="attempt-question-results-title">逐题结果</h2>
        <ol>
          {record.question_results.map((result, index) => {
            const answer = answerText(record.answers[result.question_id]);
            return (
              <li key={result.question_id}>
                <h3>第 {index + 1} 题</h3>
                <p>{result.correct ? "答对" : "未答对"}</p>
                {answer === null ? null : (
                  <p>
                    <span>本机作答</span> {answer}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {attemptMistakes.length === 0 ? null : (
        <section aria-labelledby="attempt-mistake-evidence-title">
          <h2 id="attempt-mistake-evidence-title">本机错题证据</h2>
          <ul>
            {attemptMistakes.map((mistake) => (
              <li key={mistake.id}>
                <h3>第 {mistake.source.questionNumber} 题</h3>
                <p>{mistake.explanation}</p>
                <p>{mistake.evidence}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
