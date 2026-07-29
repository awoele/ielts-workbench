import { type FormEvent, useState } from "react";

import type { AiReviewKind, AiReviewResponse } from "../../../shared/ai-review";
import { aiReviewApi, ApiError, attemptApi } from "../../api/client";
import {
  createOwnMaterialPracticeId,
  OwnMaterialAnswerSheet,
  parseOwnMaterialAnswerKey,
  scoreOwnMaterialAnswers,
} from "../../components/OwnMaterialAnswerSheet";
import { toAttemptImportRecord } from "../../practice/attempt-sync";
import {
  createDevicePracticeRecordStore,
  parseDevicePracticeRecord,
  type DevicePracticeRecord,
} from "../../practice/device-records";

type CapabilityMode = "answers" | "draft" | "feedback";

interface PracticeNotes {
  readonly writingTask1: string;
  readonly writingTask2: string;
  readonly speakingCue: string;
  readonly speakingTranscript: string;
}

interface PrivateExternalPack {
  readonly id: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly sourceText: string;
  readonly questionCount: number;
  readonly answerKeyText: string;
  readonly savedAt: string;
}

const PRACTICE_NOTES_KEY = "ielts-workbench.practice-notes.v1";
const PRIVATE_EXTERNAL_PACKS_KEY = "ielts-workbench.private-external-packs.v1";

const emptyPracticeNotes: PracticeNotes = {
  writingTask1: "",
  writingTask2: "",
  speakingCue: "",
  speakingTranscript: "",
};

const aiReviewOptions: Array<{ value: AiReviewKind; label: string }> = [
  { value: "writing_task_2", label: "Writing Task 2" },
  { value: "speaking_transcript", label: "Speaking 文稿" },
  { value: "reading_mistake_review", label: "Reading 错题复盘" },
];

export function PracticeCapabilityWorkspace() {
  const [mode, setMode] = useState<CapabilityMode>("answers");

  return (
    <div className="page page--practice page--practice-material">
      <header className="practice-paper-header practice-material-header">
        <a className="text-action" href="/practice">
          ← 返回练习
        </a>
        <h1>使用我的材料</h1>
        <p>题面、文件、草稿和答案只保留在当前设备。</p>
      </header>

      <nav className="capability-navigation" aria-label="材料练习方式">
        <button
          type="button"
          aria-pressed={mode === "answers"}
          onClick={() => setMode("answers")}
        >
          答题核对
        </button>
        <button
          type="button"
          aria-pressed={mode === "draft"}
          onClick={() => setMode("draft")}
        >
          写作与口语稿
        </button>
        <button
          type="button"
          aria-pressed={mode === "feedback"}
          onClick={() => setMode("feedback")}
        >
          练习反馈
        </button>
      </nav>

      <div className="capability-workspace">
        {mode === "answers" ? (
          <>
            <OwnMaterialAnswerSheet />
            <ExternalAnswerBuilder />
          </>
        ) : null}
        {mode === "draft" ? <SkillPracticeNotebook /> : null}
        {mode === "feedback" ? <AiReviewPanel /> : null}
      </div>
    </div>
  );
}

function loadPracticeNotes(): PracticeNotes {
  try {
    const raw = window.localStorage.getItem(PRACTICE_NOTES_KEY);
    if (raw === null) return emptyPracticeNotes;
    const parsed = JSON.parse(raw) as Partial<PracticeNotes>;
    return {
      writingTask1: typeof parsed.writingTask1 === "string" ? parsed.writingTask1 : "",
      writingTask2: typeof parsed.writingTask2 === "string" ? parsed.writingTask2 : "",
      speakingCue: typeof parsed.speakingCue === "string" ? parsed.speakingCue : "",
      speakingTranscript:
        typeof parsed.speakingTranscript === "string" ? parsed.speakingTranscript : "",
    };
  } catch {
    return emptyPracticeNotes;
  }
}

function countWords(text: string): number {
  return text.trim().length === 0 ? 0 : text.trim().split(/\s+/u).length;
}

function SkillPracticeNotebook() {
  const [notes, setNotes] = useState<PracticeNotes>(() => loadPracticeNotes());
  const [status, setStatus] = useState<string | null>(null);

  function updateNote(field: keyof PracticeNotes, value: string): void {
    setNotes((current) => ({ ...current, [field]: value }));
    setStatus(null);
  }

  function saveNotes(): void {
    try {
      window.localStorage.setItem(PRACTICE_NOTES_KEY, JSON.stringify(notes));
      setStatus("已保存。");
    } catch {
      setStatus("草稿未保存，请检查浏览器权限。");
    }
  }

  function clearNotes(): void {
    setNotes(emptyPracticeNotes);
    try {
      window.localStorage.removeItem(PRACTICE_NOTES_KEY);
    } catch {
      // Clearing the in-memory draft is still useful when storage is blocked.
    }
    setStatus("已清空。");
  }

  return (
    <section className="skill-notebook" aria-labelledby="skill-notebook-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="skill-notebook-title">本机练习稿纸</h2>
        <p>保留写作和口语文本证据，不生成官方成绩。</p>
      </header>
      <div className="skill-notebook__grid">
        <label className="field">
          <span>Writing Task 1 草稿</span>
          <textarea
            value={notes.writingTask1}
            rows={8}
            onChange={(event) => updateNote("writingTask1", event.currentTarget.value)}
            placeholder="粘贴 Task 1 题目并在这里作答。"
          />
          <small>{countWords(notes.writingTask1)} 词</small>
        </label>
        <label className="field">
          <span>Writing Task 2 草稿</span>
          <textarea
            value={notes.writingTask2}
            rows={8}
            onChange={(event) => updateNote("writingTask2", event.currentTarget.value)}
            placeholder="粘贴 Task 2 题目并在这里作答。"
          />
          <small>{countWords(notes.writingTask2)} 词</small>
        </label>
        <label className="field">
          <span>Speaking 话题卡</span>
          <textarea
            value={notes.speakingCue}
            rows={5}
            onChange={(event) => updateNote("speakingCue", event.currentTarget.value)}
            placeholder="粘贴或输入话题卡。"
          />
          <small>{notes.speakingCue.length} 字符</small>
        </label>
        <label className="field">
          <span>Speaking 文稿 / 复盘笔记</span>
          <textarea
            value={notes.speakingTranscript}
            rows={5}
            onChange={(event) =>
              updateNote("speakingTranscript", event.currentTarget.value)
            }
            placeholder="输入录音文稿、流利度记录、语法错误或有用词汇。"
          />
          <small>{countWords(notes.speakingTranscript)} 词</small>
        </label>
      </div>
      <div className="skill-notebook__actions">
        <button className="button button--primary" type="button" onClick={saveNotes}>
          保存草稿
        </button>
        <button className="button button--quiet" type="button" onClick={clearNotes}>
          清空草稿
        </button>
        {status !== null ? <p role="status">{status}</p> : null}
      </div>
    </section>
  );
}

function AiReviewPanel() {
  const [kind, setKind] = useState<AiReviewKind>("writing_task_2");
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState("");
  const [review, setReview] = useState<AiReviewResponse | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitReview(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setStatus(null);
    setReview(null);
    try {
      const result = await aiReviewApi.review({ kind, question, response });
      setReview(result);
      setStatus("AI 批改已完成。");
    } catch (error) {
      setStatus(error instanceof ApiError ? error.message : "AI 批改未能完成。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="ai-review-panel" aria-labelledby="ai-review-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="ai-review-title">AI 练习批改</h2>
        <p>结果是练习反馈，不代表官方雅思成绩。</p>
      </header>
      <form onSubmit={(event) => void submitReview(event)}>
        <div className="external-answer-builder__setup">
          <label className="field">
            <span>批改类型</span>
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.currentTarget.value as AiReviewKind);
                setReview(null);
                setStatus(null);
              }}
            >
              {aiReviewOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>题目 / 任务 / 错题背景</span>
          <textarea
            value={question}
            rows={6}
            onChange={(event) => {
              setQuestion(event.currentTarget.value);
              setReview(null);
              setStatus(null);
            }}
            placeholder="粘贴写作题目、口语话题卡或阅读错题背景。"
          />
        </label>
        <label className="field">
          <span>你的答案 / 文稿</span>
          <textarea
            value={response}
            rows={10}
            onChange={(event) => {
              setResponse(event.currentTarget.value);
              setReview(null);
              setStatus(null);
            }}
            placeholder="粘贴作文、口语文稿或错题笔记。"
          />
        </label>
        <div className="skill-notebook__actions">
          <button className="button button--primary" type="submit" disabled={submitting}>
            {submitting ? "正在批改…" : "开始 AI 批改"}
          </button>
          {status !== null ? <p role="status">{status}</p> : null}
        </div>
      </form>
      {review !== null ? <AiReviewReport review={review} /> : null}
    </section>
  );
}

function AiReviewReport({ review }: { readonly review: AiReviewResponse }) {
  return (
    <article className="ai-review-report">
      <header>
        <p className="eyebrow">{review.evaluator}</p>
        <h3>{review.result.estimated_band.toFixed(1)}</h3>
        <p>{review.result.summary}</p>
      </header>
      <ol>
        {review.result.criteria.map((criterion) => (
          <li key={criterion.name}>
            <strong>
              {criterion.name} / {criterion.band.toFixed(1)}
            </strong>
            <p>{criterion.feedback}</p>
            <small>{criterion.next_step}</small>
          </li>
        ))}
      </ol>
      <section>
        <h4>下一步改进</h4>
        <ul>
          {review.result.improvements.map((item) => (
            <li key={`${item.priority}-${item.issue}`}>
              <strong>{item.issue}</strong>
              <span>{item.action}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function loadPrivateExternalPacks(): PrivateExternalPack[] {
  try {
    const raw = window.localStorage.getItem(PRIVATE_EXTERNAL_PACKS_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item): PrivateExternalPack | null => {
        if (typeof item !== "object" || item === null) return null;
        const pack = item as Partial<PrivateExternalPack>;
        if (
          typeof pack.id !== "string" ||
          typeof pack.title !== "string" ||
          typeof pack.sourceUrl !== "string" ||
          typeof pack.sourceText !== "string" ||
          typeof pack.questionCount !== "number" ||
          typeof pack.answerKeyText !== "string" ||
          typeof pack.savedAt !== "string"
        ) return null;
        return pack as PrivateExternalPack;
      })
      .filter((pack): pack is PrivateExternalPack => pack !== null);
  } catch {
    return [];
  }
}

function savePrivateExternalPacks(packs: readonly PrivateExternalPack[]): void {
  window.localStorage.setItem(PRIVATE_EXTERNAL_PACKS_KEY, JSON.stringify(packs));
}

function createPracticeAttemptId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid !== undefined) return uuid;
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/gu, (part) => {
    const random = Math.floor(Math.random() * 16);
    const value = part === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function uploadSelfMarkedRecord(record: DevicePracticeRecord): void {
  void attemptApi.import([toAttemptImportRecord(record)]).catch(() => {
    // The local record remains the offline retry source.
  });
}

function ExternalAnswerBuilder() {
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [questionCountInput, setQuestionCountInput] = useState("10");
  const [answerKeyInput, setAnswerKeyInput] = useState("");
  const [answers, setAnswers] = useState<string[]>(Array.from({ length: 10 }, () => ""));
  const [result, setResult] = useState<ReturnType<typeof scoreOwnMaterialAnswers> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [savedPacks, setSavedPacks] = useState<PrivateExternalPack[]>(() =>
    loadPrivateExternalPacks(),
  );

  const questionCount = /^\d{1,2}$/u.test(questionCountInput)
    ? Number.parseInt(questionCountInput, 10)
    : Number.NaN;
  const validQuestionCount =
    Number.isInteger(questionCount) && questionCount >= 1 && questionCount <= 40;

  function resizeAnswers(nextCountText: string): void {
    setQuestionCountInput(nextCountText);
    const nextCount = /^\d{1,2}$/u.test(nextCountText)
      ? Number.parseInt(nextCountText, 10)
      : Number.NaN;
    if (Number.isInteger(nextCount) && nextCount >= 1 && nextCount <= 40) {
      setAnswers((current) =>
        Array.from({ length: nextCount }, (_, index) => current[index] ?? ""),
      );
      setResult(null);
      setMessage(null);
    }
  }

  function savePrivatePack(): void {
    if (sourceTitle.trim().length === 0) return setMessage("请先填写题源名称。");
    if (sourceText.trim().length === 0) return setMessage("请先粘贴题面、文章或题目文本。");
    if (!validQuestionCount) return setMessage("题数必须是 1-40 之间的整数。");
    if (answerKeyInput.trim().length === 0) return setMessage("请先填写答案键。");
    try {
      parseOwnMaterialAnswerKey(answerKeyInput, questionCount);
      const now = new Date().toISOString();
      const pack: PrivateExternalPack = {
        id: createOwnMaterialPracticeId(`private ${sourceTitle} ${sourceUrl} ${now}`),
        title: sourceTitle.trim(),
        sourceUrl: sourceUrl.trim(),
        sourceText,
        questionCount,
        answerKeyText: answerKeyInput,
        savedAt: now,
      };
      const nextPacks = [
        pack,
        ...savedPacks.filter((savedPack) => savedPack.title !== pack.title),
      ].slice(0, 30);
      savePrivateExternalPacks(nextPacks);
      setSavedPacks(nextPacks);
      setMessage("题包已保存。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "答案键无法识别，请检查后重试。");
    }
  }

  function openPrivatePack(pack: PrivateExternalPack): void {
    setSourceTitle(pack.title);
    setSourceUrl(pack.sourceUrl);
    setSourceText(pack.sourceText);
    setAnswerKeyInput(pack.answerKeyText);
    resizeAnswers(String(pack.questionCount));
    setResult(null);
    setMessage("题包已载入。");
  }

  function deletePrivatePack(packId: string): void {
    const nextPacks = savedPacks.filter((pack) => pack.id !== packId);
    savePrivateExternalPacks(nextPacks);
    setSavedPacks(nextPacks);
    setMessage("题包已删除。");
  }

  function submitExternal(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (sourceTitle.trim().length === 0) return setMessage("请先填写外部题源名称。");
    if (!validQuestionCount) return setMessage("题数必须是 1-40 之间的整数。");
    try {
      const answerKey = parseOwnMaterialAnswerKey(answerKeyInput, questionCount);
      const score = scoreOwnMaterialAnswers(answers, answerKey);
      setResult(score);
      const record = parseDevicePracticeRecord({
        practice_id: createOwnMaterialPracticeId(`external ${sourceTitle} ${sourceUrl}`),
        attempt_id: `external-${createPracticeAttemptId()}`,
        submitted_at: new Date().toISOString(),
        answers: Object.fromEntries(score.results.map((item) => [`q${item.number}`, item.learnerAnswer])),
        question_results: score.results.map((item) => ({
          question_id: `q${item.number}`,
          correct: item.correct,
        })),
        correct: score.correct,
        total: score.total,
        title: sourceTitle.trim(),
        skill: null,
        marking_mode: "self_marked",
      });
      let savedLocally = true;
      try {
        createDevicePracticeRecordStore().save(record);
      } catch {
        savedLocally = false;
      }
      uploadSelfMarkedRecord(record);
      setMessage(savedLocally ? "已核对并保存。" : "已核对；本机保存失败，正在尝试云端同步。");
    } catch (error) {
      setResult(null);
      setMessage(error instanceof Error ? error.message : "答案键无法识别，请检查后重试。");
    }
  }

  return (
    <section className="external-answer-builder" aria-labelledby="external-answer-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="external-answer-title">外部题源答题器</h2>
        <p>录入外站题源、题数和答案键，核对后保存结果。</p>
      </header>
      <form onSubmit={submitExternal}>
        <div className="external-answer-builder__setup">
          <label className="field">
            <span>题源名称</span>
            <input value={sourceTitle} maxLength={256} onChange={(event) => setSourceTitle(event.currentTarget.value)} placeholder="例如 British Council Reading Practice 01" />
          </label>
          <label className="field">
            <span>来源链接</span>
            <input value={sourceUrl} onChange={(event) => setSourceUrl(event.currentTarget.value)} placeholder="https://..." />
          </label>
          <label className="field">
            <span>题数</span>
            <input type="number" min={1} max={40} value={questionCountInput} onChange={(event) => resizeAnswers(event.currentTarget.value)} />
          </label>
        </div>
        <label className="field">
          <span>答案键，每行一题；多个可接受答案用 | 分隔</span>
          <textarea value={answerKeyInput} rows={8} onChange={(event) => { setAnswerKeyInput(event.currentTarget.value); setResult(null); setMessage(null); }} placeholder={"A\nTRUE|T\nurban heat island"} />
        </label>
        <label className="field">
          <span>题面 / 文章 / 选项（可选）</span>
          <textarea value={sourceText} rows={10} onChange={(event) => { setSourceText(event.currentTarget.value); setResult(null); setMessage(null); }} placeholder="粘贴题面、文章或选项" />
        </label>
        {validQuestionCount ? (
          <ol className="external-answer-builder__grid">
            {answers.map((answer, index) => (
              <li key={index}>
                <label>
                  <span>{index + 1}</span>
                  <input value={answer} onChange={(event) => { const value = event.currentTarget.value; setAnswers((current) => current.map((item, currentIndex) => currentIndex === index ? value : item)); setResult(null); setMessage(null); }} aria-label={`外部题源第 ${index + 1} 题答案`} />
                </label>
              </li>
            ))}
          </ol>
        ) : null}
        <div className="skill-notebook__actions">
          <button className="button button--quiet" type="button" onClick={savePrivatePack}>保存为本机题包</button>
          <button className="button button--primary" type="submit">核对并保存</button>
          {message !== null ? <p role="status">{message}</p> : null}
        </div>
      </form>
      {sourceText.trim().length > 0 ? (
        <article className="external-answer-builder__paper" aria-label="本机题面预览">
          <header><h3>{sourceTitle.trim() || "未命名本机题包"}</h3></header>
          <pre>{sourceText}</pre>
        </article>
      ) : null}
      {result !== null ? <div className="external-answer-builder__result" role="status"><strong>{result.correct} / {result.total}</strong><span>已核对</span></div> : null}
      {savedPacks.length > 0 ? (
        <section className="private-pack-list" aria-labelledby="private-pack-list-title">
          <header><h3 id="private-pack-list-title">已保存的本机题包</h3></header>
          <ol>
            {savedPacks.map((pack) => (
              <li key={pack.id}>
                <div><strong>{pack.title}</strong><small>{pack.questionCount} 题 / {new Date(pack.savedAt).toLocaleString()}</small>{pack.sourceUrl.length > 0 ? <span>{pack.sourceUrl}</span> : null}</div>
                <button className="button button--quiet" type="button" onClick={() => openPrivatePack(pack)}>载入</button>
                <button className="text-action" type="button" onClick={() => deletePrivatePack(pack.id)}>删除</button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </section>
  );
}
