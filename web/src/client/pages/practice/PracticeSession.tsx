import type { FormEvent } from "react";

import type {
  PracticeQuestion,
  PracticeSetDetail,
} from "../../../shared/practice";
import { EvidenceIndex } from "../../components/EvidenceIndex";
import { MediaFrame } from "../../components/MediaFrame";
import { photoForPracticeSet } from "../../media/study-photos";

export interface PracticeSessionProps {
  readonly practiceSet: PracticeSetDetail;
  readonly answers: Readonly<Record<string, string>>;
  readonly answeredCount: number;
  readonly error: string | null;
  readonly storageWarning: string | null;
  readonly submitting: boolean;
  readonly onAnswerChange: (questionId: string, response: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly onExit: () => void;
}

export function PracticeSession({
  practiceSet,
  answers,
  answeredCount,
  error,
  storageWarning,
  submitting,
  onAnswerChange,
  onSubmit,
  onExit,
}: PracticeSessionProps) {
  return (
    <div className="page page--practice">
      <nav className="practice-jump-nav" aria-label="练习区域快捷切换">
        <a href="#reading-passage">看原文</a>
        <a href="#answer-sheet">去答题</a>
      </nav>

      <header
        className="practice-paper-header practice-paper-header--session surface-card"
        data-practice-header
      >
        <div className="practice-paper-header__copy">
          <div className="practice-paper-header__topline">
            <a
              className="text-action"
              aria-label="返回练习库"
              href="/library/practice"
              onClick={(event) => {
                event.preventDefault();
                onExit();
              }}
            >
              ← 返回练习库
            </a>
            <EvidenceIndex>{practiceSet.public_label}</EvidenceIndex>
          </div>
          <div
            className="practice-paper-header__summary"
            data-practice-summary
          >
            <div className="practice-paper-header__lead">
              <h1>{practiceSet.title}</h1>
              <p>{practiceSet.instructions}</p>
            </div>
            <dl aria-label="练习概览">
              <div>
                <dt>时间</dt>
                <dd>{Math.round(practiceSet.duration_seconds / 60)} 分钟</dd>
              </div>
              <div>
                <dt>题数</dt>
                <dd>{practiceSet.question_count}</dd>
              </div>
              <div>
                <dt>已答</dt>
                <dd>{answeredCount}</dd>
              </div>
            </dl>
          </div>
        </div>
      </header>

      {storageWarning !== null ? (
        <p className="field-error" role="alert">
          {storageWarning}
        </p>
      ) : null}

      {error !== null ? (
        <section className="async-state async-state--error" role="alert">
          <p className="status-signal">提交未完成</p>
          <p>{error}</p>
        </section>
      ) : null}

      <form className="practice-workspace" onSubmit={onSubmit}>
        <article
          className="reading-passage surface-card"
          id="reading-passage"
          aria-labelledby="passage-title"
          data-practice-passage
        >
          <p className="eyebrow">Reading passage</p>
          <MediaFrame
            {...photoForPracticeSet(practiceSet.set_id, practiceSet.skill)}
            aspect="landscape"
            className="reading-passage__media"
            label="Practice visual"
          />
          <h2 id="passage-title">{practiceSet.passage.title}</h2>
          {practiceSet.passage.sections.map((section) => (
            <section key={section.section_label}>
              <h3>{section.section_label}</h3>
              <p>{section.text}</p>
            </section>
          ))}
        </article>

        <aside
          className="question-sheet surface-card"
          id="answer-sheet"
          aria-label="答题区"
          data-answer-sheet
        >
          <header>
            <p>ANSWER SHEET</p>
            <span>
              {answeredCount} / {practiceSet.question_count}
            </span>
          </header>
          {practiceSet.questions.map((question) => (
            <QuestionField
              key={question.question_id}
              question={question}
              value={answers[question.question_id] ?? ""}
              onChange={(value) => onAnswerChange(question.question_id, value)}
            />
          ))}
          <footer className="question-sheet__submit">
            <p>
              {practiceSet.question_count - answeredCount > 0
                ? `还有 ${practiceSet.question_count - answeredCount} 题未答；仍可提交。`
                : "已完成全部题目，可以提交核对。"}
            </p>
            <button
              className="button button--primary"
              type="submit"
              disabled={submitting}
            >
              {submitting ? "正在核对…" : "提交并核对答案"}
            </button>
          </footer>
        </aside>
      </form>
    </div>
  );
}

function QuestionField({
  question,
  value,
  onChange,
}: {
  readonly question: PracticeQuestion;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const answerLimitId = `${question.question_id}-answer-limit`;

  return (
    <fieldset className="question-field">
      <legend>
        <span>{question.number}</span>
        {question.prompt}
      </legend>
      {question.answer_limit !== null ? (
        <p id={answerLimitId}>{question.answer_limit}</p>
      ) : null}
      {question.question_type === "gap_fill" ? (
        <input
          aria-label={`第 ${question.number} 题答案`}
          aria-describedby={
            question.answer_limit === null ? undefined : answerLimitId
          }
          type="text"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          autoComplete="off"
        />
      ) : (
        <div className="question-options">
          {question.options.map((option) => (
            <label key={option.value}>
              <input
                aria-describedby={
                  question.answer_limit === null ? undefined : answerLimitId
                }
                type="radio"
                name={question.question_id}
                value={option.value}
                checked={value === option.value}
                onChange={(event) => onChange(event.currentTarget.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
