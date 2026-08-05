import { type FormEvent, useMemo, useState } from "react";

import type {
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../../shared/practice";
import { attemptReviewPath } from "../../app/router";
import { EvidenceIndex } from "../../components/EvidenceIndex";
import {
  cardInputFromResult,
  mistakesFromSubmission,
} from "../../review/practice-result-bridge";
import type { ReviewStore } from "../../review/review-store";
import type {
  VocabularyCardKind,
  VocabularyWorkspaceStore,
} from "../../vocabulary/workspace";

export interface PracticeResultProps {
  readonly practiceSet: PracticeSetDetail;
  readonly submission: PracticeSubmissionResponse;
  readonly reviewStore: ReviewStore;
  readonly vocabularyStore: VocabularyWorkspaceStore;
  readonly storageWarning: string | null;
  readonly onNavigate: (path: string) => void;
  readonly onRestart: () => void;
}

export function PracticeResult({
  practiceSet,
  submission,
  reviewStore,
  vocabularyStore,
  storageWarning,
  onNavigate,
  onRestart,
}: PracticeResultProps) {
  const defaultQuestionId = useMemo(
    () =>
      submission.results.find((result) => !result.is_correct)?.question_id ??
      submission.results[0]?.question_id ??
      "",
    [submission.results],
  );
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureKind, setCaptureKind] =
    useState<VocabularyCardKind>("word");
  const [captureQuestionId, setCaptureQuestionId] =
    useState(defaultQuestionId);
  const [captureTarget, setCaptureTarget] = useState("");
  const [actionWarning, setActionWarning] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  function reviewMistakes(): void {
    setActionWarning(null);
    setActionStatus(null);
    try {
      const mistakes = mistakesFromSubmission(
        practiceSet,
        submission,
        new Date().toISOString(),
      );
      reviewStore.upsertMistakes(mistakes);
      setActionStatus(
        mistakes.length === 0
          ? "本次没有错题。"
          : `已将 ${mistakes.length} 道错题加入明日复习。`,
      );
      onNavigate(attemptReviewPath(submission.attempt_id));
    } catch {
      setActionWarning("错题未保存：本机错题复盘存储失败。");
    }
  }

  function saveCapture(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setActionWarning(null);
    setActionStatus(null);
    const result = submission.results.find(
      (candidate) => candidate.question_id === captureQuestionId,
    );
    if (result === undefined) {
      setActionWarning("摘录未保存：请选择来源题目。");
      return;
    }

    try {
      vocabularyStore.addCards(
        cardInputFromResult(
          result,
          submission.attempt_id,
          `direct:${practiceSet.set_id}`,
          { kind: captureKind, target: captureTarget },
        ),
      );
      setCaptureTarget("");
      setActionStatus("已加入词句复习。");
    } catch {
      setActionWarning("摘录未保存：本机词汇复习存储失败。");
    }
  }

  return (
    <div className="page page--practice practice-review">
      <header
        className="practice-result surface-card"
        id="practice-result"
        tabIndex={-1}
      >
        <EvidenceIndex>本次核对结果</EvidenceIndex>
        <div className="practice-result__summary">
          <h1>
            {submission.correct_count} / {submission.question_count}
          </h1>
          <div>
            <h2>{practiceSet.title}</h2>
            <p>正确率 {submission.accuracy_percent}%</p>
          </div>
        </div>
        {storageWarning !== null ? (
          <p className="field-error" role="alert">
            {storageWarning}
          </p>
        ) : null}
        {actionWarning !== null ? (
          <p className="field-error" role="alert">
            {actionWarning}
          </p>
        ) : null}
        {actionStatus !== null ? <p role="status">{actionStatus}</p> : null}
        <div className="page-actions">
          <button
            className="button button--primary"
            type="button"
            onClick={reviewMistakes}
          >
            复盘错题
          </button>
          <button
            className="button button--quiet"
            type="button"
            aria-expanded={captureOpen}
            onClick={() => setCaptureOpen((current) => !current)}
          >
            摘录词句
          </button>
          <button
            className="button button--quiet"
            type="button"
            onClick={() => onNavigate("/")}
          >
            完成本次复盘
          </button>
          <button
            className="button button--quiet"
            type="button"
            onClick={onRestart}
          >
            立即重做
          </button>
          <button
            className="button button--quiet"
            type="button"
            onClick={() => onNavigate("/library/practice")}
          >
            返回资料库
          </button>
        </div>

        {captureOpen ? (
          <form className="practice-result__capture" onSubmit={saveCapture}>
            <label>
              <span>摘录类型</span>
              <select
                aria-label="摘录类型"
                value={captureKind}
                onChange={(event) =>
                  setCaptureKind(event.currentTarget.value as VocabularyCardKind)
                }
              >
                <option value="word">word</option>
                <option value="phrase">phrase</option>
                <option value="sentence">sentence</option>
              </select>
            </label>
            <label>
              <span>来源题目</span>
              <select
                aria-label="来源题目"
                value={captureQuestionId}
                onChange={(event) =>
                  setCaptureQuestionId(event.currentTarget.value)
                }
              >
                {submission.results.map((result) => (
                  <option key={result.question_id} value={result.question_id}>
                    第 {result.number} 题 · {result.prompt}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>摘录内容</span>
              <input
                aria-label="摘录内容"
                type="text"
                value={captureTarget}
                onChange={(event) => setCaptureTarget(event.currentTarget.value)}
                autoComplete="off"
                required
              />
            </label>
            <button className="button button--primary" type="submit">
              保存摘录
            </button>
          </form>
        ) : null}
      </header>

      <ol className="review-list">
        {submission.results.map((result) => (
          <li
            className="review-list__item"
            key={result.question_id}
            data-correct={result.is_correct ? "true" : "false"}
          >
            <header>
              <span>第 {result.number} 题</span>
              <strong>{result.is_correct ? "正确" : "需复习"}</strong>
            </header>
            <p className="review-list__prompt">{result.prompt}</p>
            <dl>
              <div>
                <dt>你的答案</dt>
                <dd>{result.learner_response || "未作答"}</dd>
              </div>
              <div>
                <dt>正确答案</dt>
                <dd>{result.expected_answers.join(" / ")}</dd>
              </div>
            </dl>
            <p>{result.explanation}</p>
            <p className="review-list__evidence">证据：{result.evidence}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
