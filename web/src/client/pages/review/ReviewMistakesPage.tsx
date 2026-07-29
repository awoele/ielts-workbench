import { useMemo, useState, type FormEvent } from "react";

import {
  createReviewStore,
  type ReviewStore,
} from "../../review/review-store";
import type { MistakeReviewItem } from "../../study-loop/model";
import { ReviewSectionNav } from "./ReviewSectionNav";

export interface ReviewMistakesPageProps {
  readonly reviewStore?: ReviewStore;
}

function safeDefaultStore(): ReviewStore | null {
  try {
    return createReviewStore();
  } catch {
    return null;
  }
}

function readScheduledMistakes(
  store: ReviewStore | null,
): MistakeReviewItem[] {
  if (store === null) {
    return [];
  }
  return store
    .listMistakes()
    .filter((item) => item.status === "scheduled")
    .sort((left, right) => {
      const dueDifference =
        Date.parse(left.dueAt ?? "9999-12-31T23:59:59.999Z") -
        Date.parse(right.dueAt ?? "9999-12-31T23:59:59.999Z");
      return dueDifference !== 0
        ? dueDifference
        : left.id.localeCompare(right.id);
    });
}

export function ReviewMistakesPage({ reviewStore }: ReviewMistakesPageProps) {
  const store = useMemo(
    () => reviewStore ?? safeDefaultStore(),
    [reviewStore],
  );
  const [mistakes, setMistakes] = useState<MistakeReviewItem[]>(() => {
    try {
      return readScheduledMistakes(store);
    } catch {
      return [];
    }
  });
  const [error, setError] = useState<string | null>(() => {
    if (store === null) {
      return "本机错题记录暂时不可读取，原有内容已保持原样。";
    }
    try {
      store.listMistakes();
      return null;
    } catch {
      return "本机错题记录暂时不可读取，原有内容已保持原样。";
    }
  });

  function refresh(): void {
    try {
      setMistakes(readScheduledMistakes(store));
      setError(null);
    } catch {
      setError("本机错题记录未能更新，原有内容已保持原样。");
    }
  }

  function saveNotes(
    event: FormEvent<HTMLFormElement>,
    mistakeId: string,
  ): void {
    event.preventDefault();
    if (store === null) {
      setError("本机错题记录暂时不可写入。");
      return;
    }
    const values = new FormData(event.currentTarget);
    try {
      store.updateMistakeNotes(mistakeId, {
        errorType: String(values.get("errorType") ?? "").trim(),
        improvementAction: String(
          values.get("improvementAction") ?? "",
        ).trim(),
      });
      refresh();
    } catch {
      setError("错题笔记未能保存，原有内容已保持原样。");
    }
  }

  function recordRedo(mistakeId: string, correct: boolean): void {
    if (store === null) {
      setError("本机错题记录暂时不可写入。");
      return;
    }
    try {
      store.recordMistakeRedo(mistakeId, correct);
      refresh();
    } catch {
      setError("重做结果未能保存，原有内容已保持原样。");
    }
  }

  return (
    <div className="page page--review-mistakes">
      <header className="page-header">
        <div className="page-header__copy">
          <p className="eyebrow">MISTAKE REVIEW</p>
          <h1>错题复盘</h1>
        </div>
      </header>

      <ReviewSectionNav current="mistakes" />

      {error === null ? null : <p role="alert">{error}</p>}

      {mistakes.length === 0 ? (
        <p role="status">当前没有待复盘错题</p>
      ) : (
        <ol className="review-mistake-list">
          {mistakes.map((mistake) => (
            <li key={mistake.id}>
              <article>
                <header>
                  <p>
                    第 {mistake.source.questionNumber} 题 · {mistake.source.taskType ?? "未分类题型"}
                  </p>
                  <h2>{mistake.title}</h2>
                </header>
                <p>{mistake.prompt}</p>
                <dl>
                  <div>
                    <dt>正确答案</dt>
                    <dd>{mistake.expectedAnswers.join(" / ")}</dd>
                  </div>
                  <div>
                    <dt>解释</dt>
                    <dd>{mistake.explanation}</dd>
                  </div>
                  <div>
                    <dt>依据</dt>
                    <dd>{mistake.evidence}</dd>
                  </div>
                </dl>

                <form onSubmit={(event) => saveNotes(event, mistake.id)}>
                  <label>
                    错因
                    <input
                      name="errorType"
                      defaultValue={mistake.errorType}
                      maxLength={500}
                    />
                  </label>
                  <label>
                    下次怎么改
                    <textarea
                      name="improvementAction"
                      defaultValue={mistake.improvementAction}
                      maxLength={1_000}
                    />
                  </label>
                  <button type="submit">保存笔记</button>
                </form>

                <div aria-label={`${mistake.title} 重做结果`}>
                  <button
                    type="button"
                    onClick={() => recordRedo(mistake.id, true)}
                  >
                    重做答对
                  </button>
                  <button
                    type="button"
                    onClick={() => recordRedo(mistake.id, false)}
                  >
                    重做仍错
                  </button>
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
