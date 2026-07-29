import type {
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../../shared/practice";

export interface PracticeResultProps {
  readonly practiceSet: PracticeSetDetail;
  readonly submission: PracticeSubmissionResponse;
  readonly storageWarning: string | null;
  readonly onRestart: () => void;
  readonly onReturnToLibrary: () => void;
}

export function PracticeResult({
  practiceSet,
  submission,
  storageWarning,
  onRestart,
  onReturnToLibrary,
}: PracticeResultProps) {
  return (
    <div className="page page--practice practice-review">
      <header className="practice-result" id="practice-result" tabIndex={-1}>
        <p className="eyebrow">本次核对结果</p>
        <h1>
          {submission.correct_count} / {submission.question_count}
        </h1>
        <p>
          {practiceSet.title} · 正确率 {submission.accuracy_percent}%
        </p>
        {storageWarning !== null ? (
          <p className="field-error">{storageWarning}</p>
        ) : null}
        <div className="page-actions">
          <button className="button button--primary" type="button" onClick={onRestart}>
            重新练习
          </button>
          <a
            className="button button--quiet"
            href="/library/practice"
            onClick={(event) => {
              event.preventDefault();
              onReturnToLibrary();
            }}
          >
            返回练习库
          </a>
        </div>
      </header>

      <ol className="review-list">
        {submission.results.map((result) => (
          <li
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
