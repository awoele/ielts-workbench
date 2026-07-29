import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  createDevicePracticeRecordStore,
  parseDevicePracticeRecord,
  type DevicePracticeRecord,
  type DeviceRecordStorage,
} from "../practice/device-records";
import { toAttemptImportRecord } from "../practice/attempt-sync";
import { attemptApi } from "../api/client";

const DEFAULT_QUESTION_COUNT = 10;
const MIN_QUESTION_COUNT = 1;
const MAX_QUESTION_COUNT = 40;

export type OwnMaterialAnswerKey = string[][];

export interface OwnMaterialQuestionScore {
  number: number;
  learnerAnswer: string;
  acceptedAnswers: string[];
  correct: boolean;
}

export interface OwnMaterialScore {
  correct: number;
  total: number;
  results: OwnMaterialQuestionScore[];
}

export interface OwnMaterialAnswerSheetProps {
  storage?: DeviceRecordStorage;
  now?: () => Date;
  createAttemptId?: () => string;
  uploadAttempt?: (record: DevicePracticeRecord) => Promise<unknown>;
}

interface LocalFilePreview {
  name: string;
  url: string;
}

function normalizeAnswer(answer: string): string {
  return answer.trim().toLocaleLowerCase("en-US");
}

function assertQuestionCount(questionCount: number): void {
  if (
    !Number.isInteger(questionCount) ||
    questionCount < MIN_QUESTION_COUNT ||
    questionCount > MAX_QUESTION_COUNT
  ) {
    throw new Error("题数必须是 1–40 之间的整数。");
  }
}

export function parseOwnMaterialAnswerKey(
  rawAnswerKey: string,
  questionCount: number,
): OwnMaterialAnswerKey {
  assertQuestionCount(questionCount);

  const normalizedLineEndings = rawAnswerKey.replace(/\r\n?/gu, "\n").trim();
  if (normalizedLineEndings.length === 0) {
    throw new Error("请粘贴答案键，每行对应一道题。");
  }

  const lines = normalizedLineEndings.split("\n");
  if (lines.length !== questionCount) {
    throw new Error(
      `答案键需要 ${questionCount} 行，当前检测到 ${lines.length} 行。`,
    );
  }

  return lines.map((line, lineIndex) => {
    if (line.trim().length === 0) {
      throw new Error(`答案键第 ${lineIndex + 1} 行不能为空。`);
    }

    const variants = line.split("|").map((variant) => variant.trim());
    if (variants.some((variant) => variant.length === 0)) {
      throw new Error(
        `答案键第 ${lineIndex + 1} 行包含空的可接受答案。`,
      );
    }

    const seen = new Set<string>();
    return variants.filter((variant) => {
      const normalized = normalizeAnswer(variant);
      if (seen.has(normalized)) {
        return false;
      }
      seen.add(normalized);
      return true;
    });
  });
}

export function scoreOwnMaterialAnswers(
  learnerAnswers: readonly string[],
  answerKey: OwnMaterialAnswerKey,
): OwnMaterialScore {
  if (learnerAnswers.length !== answerKey.length) {
    throw new Error("作答数量与答案键数量不一致。");
  }

  const results = answerKey.map((acceptedAnswers, index) => {
    if (acceptedAnswers.length === 0) {
      throw new Error(`答案键第 ${index + 1} 行没有可用答案。`);
    }

    const learnerAnswer = learnerAnswers[index]?.trim() ?? "";
    const normalizedLearnerAnswer = normalizeAnswer(learnerAnswer);
    const correct = acceptedAnswers.some(
      (acceptedAnswer) =>
        normalizeAnswer(acceptedAnswer) === normalizedLearnerAnswer,
    );

    return {
      number: index + 1,
      learnerAnswer,
      acceptedAnswers: [...acceptedAnswers],
      correct,
    };
  });

  return {
    correct: results.filter((result) => result.correct).length,
    total: results.length,
    results,
  };
}

export function createOwnMaterialPracticeId(practiceName: string): string {
  const normalizedName = practiceName
    .trim()
    .normalize("NFKC")
    .toLocaleLowerCase("en-US");
  if (normalizedName.length === 0) {
    throw new Error("练习名称不能为空。");
  }

  let hash = 2_166_136_261;
  for (const character of normalizedName) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return `own-material-${(hash >>> 0).toString(36)}`;
}

function defaultAttemptId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `own-${crypto.randomUUID()}`;
  }
  return `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function parseQuestionCount(value: string): number | null {
  if (!/^\d{1,2}$/u.test(value)) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return parsed >= MIN_QUESTION_COUNT && parsed <= MAX_QUESTION_COUNT
    ? parsed
    : null;
}

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    (file.type === "" && file.name.toLocaleLowerCase("en-US").endsWith(".pdf"))
  );
}

function isAudio(file: File): boolean {
  if (file.type.startsWith("audio/")) {
    return true;
  }
  if (file.type !== "") {
    return false;
  }
  return /\.(?:aac|flac|m4a|mp3|ogg|wav)$/iu.test(file.name);
}

function useLocalFilePreview() {
  const [preview, setPreview] = useState<LocalFilePreview | null>(null);

  useEffect(() => {
    return () => {
      if (preview !== null) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview]);

  const select = (file: File): void => {
    const url = URL.createObjectURL(file);
    setPreview({ name: file.name, url });
  };

  const clear = (): void => setPreview(null);

  return { clear, preview, select } as const;
}

export function OwnMaterialAnswerSheet({
  storage,
  now = () => new Date(),
  createAttemptId = defaultAttemptId,
  uploadAttempt = (record) =>
    attemptApi.import([toAttemptImportRecord(record)]),
}: OwnMaterialAnswerSheetProps) {
  const idPrefix = useId();
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const pdf = useLocalFilePreview();
  const audio = useLocalFilePreview();
  const [practiceName, setPracticeName] = useState("");
  const [questionCountInput, setQuestionCountInput] = useState(
    String(DEFAULT_QUESTION_COUNT),
  );
  const questionCount = parseQuestionCount(questionCountInput);
  const [answerKeyInput, setAnswerKeyInput] = useState("");
  const [learnerAnswers, setLearnerAnswers] = useState<string[]>(
    Array.from({ length: DEFAULT_QUESTION_COUNT }, () => ""),
  );
  const [score, setScore] = useState<OwnMaterialScore | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  useEffect(() => {
    if (questionCount === null) {
      return;
    }
    setLearnerAnswers((current) =>
      Array.from({ length: questionCount }, (_, index) => current[index] ?? ""),
    );
    setScore(null);
    setStorageWarning(null);
  }, [questionCount]);

  function resetFeedback(): void {
    setScore(null);
    setFormError(null);
    setStorageWarning(null);
  }

  function handlePdfChange(event: ChangeEvent<HTMLInputElement>): void {
    resetFeedback();
    const file = event.currentTarget.files?.[0];
    if (file === undefined) {
      pdf.clear();
      return;
    }
    if (!isPdf(file)) {
      pdf.clear();
      event.currentTarget.value = "";
      setFormError("请选择 PDF 文件作为题目材料。");
      return;
    }

    try {
      pdf.select(file);
    } catch {
      pdf.clear();
      event.currentTarget.value = "";
      setFormError("浏览器未能打开这个 PDF，请重新选择。");
    }
  }

  function handleAudioChange(event: ChangeEvent<HTMLInputElement>): void {
    resetFeedback();
    const file = event.currentTarget.files?.[0];
    if (file === undefined) {
      audio.clear();
      return;
    }
    if (!isAudio(file)) {
      audio.clear();
      event.currentTarget.value = "";
      setFormError("音频格式无法识别，请选择常见音频文件。");
      return;
    }

    try {
      audio.select(file);
    } catch {
      audio.clear();
      event.currentTarget.value = "";
      setFormError("浏览器未能打开这个音频，请重新选择。");
    }
  }

  function handleAnswerChange(index: number, answer: string): void {
    resetFeedback();
    setLearnerAnswers((current) =>
      current.map((value, currentIndex) =>
        currentIndex === index ? answer : value,
      ),
    );
  }

  function createCompactResult(result: OwnMaterialScore): DevicePracticeRecord {
    return parseDevicePracticeRecord({
      practice_id: createOwnMaterialPracticeId(practiceName),
      attempt_id: createAttemptId(),
      submitted_at: now().toISOString(),
      answers: Object.fromEntries(
        result.results.map((item) => [
          `q${item.number}`,
          item.learnerAnswer,
        ]),
      ),
      question_results: result.results.map((item) => ({
        question_id: `q${item.number}`,
        correct: item.correct,
      })),
      correct: result.correct,
      total: result.total,
      title: practiceName.trim(),
      skill: null,
      marking_mode: "self_marked",
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    setStorageWarning(null);

    if (practiceName.trim().length === 0) {
      setFormError("请填写练习名称。");
      return;
    }
    if (questionCount === null) {
      setFormError("题数必须是 1–40 之间的整数。");
      return;
    }
    if (pdf.preview === null) {
      setFormError("请先选择你拥有的 PDF 题目材料。");
      return;
    }

    try {
      const answerKey = parseOwnMaterialAnswerKey(
        answerKeyInput,
        questionCount,
      );
      const nextScore = scoreOwnMaterialAnswers(learnerAnswers, answerKey);
      setScore(nextScore);
      const record = createCompactResult(nextScore);
      let savedLocally = true;

      try {
        createDevicePracticeRecordStore(storage).save(record);
      } catch {
        savedLocally = false;
        setStorageWarning(
          "答案已核对，但本机记录未能保存。文件和答案键仍未上传。",
        );
      }
      void uploadAttempt(record).catch(() => {
        setStorageWarning(
          savedLocally
            ? "答案已核对并保存在本机；云端暂未同步，稍后会自动重试。"
            : "答案已核对，但本机与云端记录均未能保存。",
        );
      });
    } catch (error) {
      setScore(null);
      setFormError(
        error instanceof Error ? error.message : "答案键无法识别，请检查后重试。",
      );
    }
  }

  function redo(): void {
    setLearnerAnswers(
      Array.from({ length: questionCount ?? DEFAULT_QUESTION_COUNT }, () => ""),
    );
    setScore(null);
    setFormError(null);
    setStorageWarning(null);
  }

  function clearAll(): void {
    pdf.clear();
    audio.clear();
    if (pdfInputRef.current !== null) {
      pdfInputRef.current.value = "";
    }
    if (audioInputRef.current !== null) {
      audioInputRef.current.value = "";
    }
    setPracticeName("");
    setQuestionCountInput(String(DEFAULT_QUESTION_COUNT));
    setAnswerKeyInput("");
    setLearnerAnswers(
      Array.from({ length: DEFAULT_QUESTION_COUNT }, () => ""),
    );
    setScore(null);
    setFormError(null);
    setStorageWarning(null);
  }

  return (
    <section
      className="own-material-answer-sheet"
      aria-labelledby={`${idPrefix}-title`}
    >
      <header className="own-material__header">
        <div className="own-material__heading">
          <h2 id={`${idPrefix}-title`}>自有材料答题纸</h2>
          <p>
            选择你合法拥有的 PDF，可附加本机音频。文件只用于当前设备预览，不会上传或写入学习记录。
          </p>
        </div>
      </header>

      <form className="own-material__form" onSubmit={handleSubmit} noValidate>
        <section className="own-material__register" aria-labelledby={`${idPrefix}-register`}>
          <header className="own-material__section-header">
            <span>01</span>
            <h3 id={`${idPrefix}-register`}>登记材料</h3>
          </header>

          <div className="own-material__register-grid">
            <label className="field">
              <span>练习名称</span>
              <input
                type="text"
                value={practiceName}
                maxLength={120}
                onChange={(event) => {
                  resetFeedback();
                  setPracticeName(event.currentTarget.value);
                }}
                placeholder="例如：Reading Practice 01"
                required
              />
            </label>

            <label className="field own-material__count-field">
              <span>题数</span>
              <input
                type="number"
                inputMode="numeric"
                min={MIN_QUESTION_COUNT}
                max={MAX_QUESTION_COUNT}
                value={questionCountInput}
                aria-invalid={questionCount === null ? "true" : undefined}
                onChange={(event) => {
                  resetFeedback();
                  setQuestionCountInput(event.currentTarget.value);
                }}
                required
              />
            </label>
          </div>

          <div className="own-material__file-grid">
            <label className="own-material__file-field">
              <span>
                题目 PDF <small>必选</small>
              </span>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handlePdfChange}
              />
            </label>
            <label className="own-material__file-field">
              <span>
                配套音频 <small>可选</small>
              </span>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={handleAudioChange}
              />
            </label>
          </div>

          <p className="own-material__privacy-note">
            浏览器只创建临时 Object URL。替换文件、清空表单或离开页面时会立即释放；文件内容不会进入 localStorage、GitHub 或云端。
          </p>
        </section>

        {pdf.preview !== null || audio.preview !== null ? (
          <section className="own-material__previews" aria-label="本机材料预览">
            {pdf.preview !== null ? (
              <div className="own-material__pdf-preview">
                <header>
                  <span>PDF / LOCAL</span>
                  <strong>{pdf.preview.name}</strong>
                </header>
                <object
                  data={pdf.preview.url}
                  type="application/pdf"
                  aria-label="本机 PDF 预览"
                >
                  <p>浏览器无法内嵌预览，但文件已在当前页面中选定。</p>
                </object>
              </div>
            ) : null}

            {audio.preview !== null ? (
              <div className="own-material__audio-preview">
                <div>
                  <span>AUDIO / LOCAL</span>
                  <strong>{audio.preview.name}</strong>
                </div>
                <audio
                  controls
                  preload="metadata"
                  src={audio.preview.url}
                  aria-label="本机音频播放器"
                />
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="own-material__key" aria-labelledby={`${idPrefix}-key`}>
          <header className="own-material__section-header">
            <span>02</span>
            <h3 id={`${idPrefix}-key`}>录入答案键</h3>
          </header>
          <label className="field">
            <span>每行一道题；多个可接受答案用 | 分隔</span>
            <textarea
              value={answerKeyInput}
              rows={Math.min(questionCount ?? 5, 12)}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                resetFeedback();
                setAnswerKeyInput(event.currentTarget.value);
              }}
              placeholder={"A\nTRUE|T\nshared garden|shared gardens"}
              required
            />
          </label>
          <p className="own-material__privacy-note">
            核对时会忽略答案两端空格和英文字母大小写。答案键只留在当前页面，不写入本机记录。
          </p>
        </section>

        <section className="own-material__answers" aria-labelledby={`${idPrefix}-answers`}>
          <header className="own-material__section-header">
            <span>03</span>
            <div>
              <h3 id={`${idPrefix}-answers`}>填写答案</h3>
              <p>{questionCount === null ? "请先输入有效题数" : `${questionCount} 题`}</p>
            </div>
          </header>

          {questionCount !== null ? (
            <ol className="own-material__answer-grid">
              {learnerAnswers.map((answer, index) => (
                <li key={index}>
                  <label>
                    <span>{index + 1}</span>
                    <input
                      type="text"
                      value={answer}
                      aria-label={`第 ${index + 1} 题答案`}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) =>
                        handleAnswerChange(index, event.currentTarget.value)
                      }
                    />
                  </label>
                </li>
              ))}
            </ol>
          ) : (
            <p className="own-material__empty">题数有效后会生成答题框。</p>
          )}
        </section>

        {formError !== null ? (
          <div className="own-material__message own-material__message--error" role="alert">
            {formError}
          </div>
        ) : null}

        {score === null ? (
          <div className="own-material__actions">
            <button className="button button--primary" type="submit">
              核对答案
            </button>
            <button className="button button--quiet" type="button" onClick={clearAll}>
              清空全部
            </button>
          </div>
        ) : null}
      </form>

      {score !== null ? (
        <section
          className="own-material__result"
          aria-labelledby={`${idPrefix}-result`}
          aria-live="polite"
        >
          <header className="own-material__result-header">
            <div>
              <p>MARKING RECORD / PRIVATE STUDY</p>
              <h3 id={`${idPrefix}-result`}>本次结果</h3>
            </div>
            <strong aria-label={`答对 ${score.correct} 题，共 ${score.total} 题`}>
              {score.correct} / {score.total}
            </strong>
          </header>

          {storageWarning !== null ? (
            <p className="own-material__message own-material__message--warning" role="status">
              {storageWarning}
            </p>
          ) : null}

          <ol className="own-material__result-list">
            {score.results.map((result) => (
              <li key={result.number} data-correct={result.correct ? "true" : "false"}>
                <span className="own-material__result-number">{result.number}</span>
                <span className="own-material__result-answer">
                  <small>你的答案</small>
                  <strong>{result.learnerAnswer || "未作答"}</strong>
                </span>
                <span className="own-material__result-key">
                  <small>正确答案</small>
                  <strong>{result.acceptedAnswers.join(" / ")}</strong>
                </span>
                <span className="own-material__result-mark">
                  {result.correct ? "正确" : "错误"}
                </span>
              </li>
            ))}
          </ol>

          <div className="own-material__result-actions">
            <button className="button button--primary" type="button" onClick={redo}>
              重新作答
            </button>
            <button className="button button--quiet" type="button" onClick={clearAll}>
              清空全部
            </button>
          </div>
        </section>
      ) : null}
    </section>
  );
}
