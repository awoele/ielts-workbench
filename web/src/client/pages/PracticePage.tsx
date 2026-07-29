import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type {
  PracticeQuestion,
  PracticeSetDetail,
  PracticeSetSummary,
  PracticeSubmissionResponse,
} from "../../shared/practice";
import type { AiReviewKind, AiReviewResponse } from "../../shared/ai-review";
import { aiReviewApi, ApiError, attemptApi, practiceApi } from "../api/client";
import {
  createOwnMaterialPracticeId,
  OwnMaterialAnswerSheet,
  parseOwnMaterialAnswerKey,
  scoreOwnMaterialAnswers,
} from "../components/OwnMaterialAnswerSheet";
import { PracticeQuestionBrowser } from "../components/PracticeQuestionBrowser";
import { useCatalog } from "../catalog/useCatalog";
import {
  createDevicePracticeRecordStore,
  parseDevicePracticeRecord,
  type DevicePracticeRecord,
} from "../practice/device-records";
import { toAttemptImportRecord } from "../practice/attempt-sync";
import {
  RESOURCE_CATEGORY_LABELS,
  STUDY_RESOURCES,
  type ResourceCategory,
  type StudyResource,
} from "../practice/resource-directory";

type Answers = Record<string, string>;
type PersonalToolId = "external" | "own-material" | "ai-review" | "notebook";

type CoverageState = "connected" | "partial" | "external";
type ResourceFilter = "all" | ResourceCategory;

interface CoverageRow {
  area: string;
  state: CoverageState;
  available: string;
  missing: string;
}

interface PracticeNotes {
  writingTask1: string;
  writingTask2: string;
  speakingCue: string;
  speakingTranscript: string;
}

const PRACTICE_NOTES_KEY = "ielts-workbench.practice-notes.v1";
const PRIVATE_EXTERNAL_PACKS_KEY = "ielts-workbench.private-external-packs.v1";

const personalToolOptions: Array<{ id: PersonalToolId; label: string }> = [
  { id: "external", label: "外部答题" },
  { id: "own-material", label: "自有材料" },
  { id: "ai-review", label: "AI 批改" },
  { id: "notebook", label: "练习稿纸" },
];

interface PrivateExternalPack {
  id: string;
  title: string;
  sourceUrl: string;
  sourceText: string;
  questionCount: number;
  answerKeyText: string;
  savedAt: string;
}

const coverageRows: CoverageRow[] = [
  {
    area: "Reading",
    state: "connected",
    available: "8 套站内原创 Academic Reading，可作答、提交、逐题核对、保存进度。",
    missing: "IELTS.org 官方原件已在下方训练台加载；结构化作答仍由站内原创题或自有材料答题卡承接。",
  },
  {
    area: "Listening",
    state: "partial",
    available: "自有材料答题卡支持本机音频、1-40 题答案录入、提交核对、保存进度。",
    missing: "站内原创听力音频题库尚未内置；当前可用 IELTS.org 官方音频配官方 PDF，或使用自有材料答题卡。",
  },
  {
    area: "Writing",
    state: "partial",
    available: "Task 1 / Task 2 本机稿纸，可保存草稿和复盘材料。",
    missing: "暂不冒充官方评分；后续可接人工或你授权的 AI 批改接口。",
  },
  {
    area: "Speaking",
    state: "partial",
    available: "Cue card 与 transcript 练习稿纸，可保存本机复盘文本。",
    missing: "浏览器录音与发音分析还未接；当前先保存文本证据。",
  },
  {
    area: "Official materials",
    state: "connected",
    available: "IELTS.org 官方 PDF 与音频已在站内原样加载，并保留本机、私有云备用。",
    missing: "备用副本不进入 GitHub；第三方原站若禁止嵌入，则保留原站打开。",
  },
];

const emptyPracticeNotes: PracticeNotes = {
  writingTask1: "",
  writingTask2: "",
  speakingCue: "",
  speakingTranscript: "",
};

const resourceFilters: Array<{ value: ResourceFilter; label: string }> = [
  { value: "all", label: "全部资源" },
  ...Object.entries(RESOURCE_CATEGORY_LABELS).map(([value, label]) => ({
    value: value as ResourceCategory,
    label,
  })),
];

const OFFICIAL_LOCAL_BASE =
  "/private-official/ielts-org-academic-samples-2023-v1";
const OFFICIAL_CLOUD_BASE =
  "https://storage.cloud.google.com/ielts-workbench-private-337893304981/official/ielts-org-academic-samples-2023-v1";

const officialDocuments = [
  {
    title: "Academic Reading sample tasks",
    path: "documents/ielts-academic-reading-sample-tasks-2023.pdf",
    sourceUrl: "https://ielts.org/cdn/Sample-tests/ielts-academic-reading-sample-tasks-2023.pdf",
  },
  {
    title: "Reading answer sheet",
    path: "documents/ielts-reading-answer-sheet-sample.pdf",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-reading/ielts-reading-answer-sheet-sample.pdf",
  },
  {
    title: "Listening sample tasks",
    path: "documents/ielts-listening-sample-tasks-2023.pdf",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening-sample-tasks-2023.pdf",
  },
  {
    title: "Listening answer sheet",
    path: "documents/ielts-listening-answer-sheet-sample.pdf",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-answer-sheet-sample.pdf",
  },
  {
    title: "Academic Writing sample tasks",
    path: "documents/ielts-academic-writing-sample-tasks-2023.pdf",
    sourceUrl: "https://ielts.org/cdn/Sample-tests/ielts-academic-writing-sample-tasks-2023.pdf",
  },
  {
    title: "Writing example responses",
    path: "documents/ielts-academic-writing-example-responses-with-examiner-comments.pdf",
    sourceUrl: "https://ielts.org/cdn/computer-delivered-sample-tests-academic-writing/ielts-academic-writing-example-responses-to-parts-1-and-2-with-band-scores-and-examiner-comments.pdf",
  },
  {
    title: "Speaking sample tasks",
    path: "documents/ielts-speaking-sample-tasks-2023.pdf",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-speaking-sample-tasks-2023.pdf",
  },
] as const;

const officialAudio = [
  {
    title: "Listening Task 1 / form completion",
    path: "audio/ielts-listening-sample-task-1-form-completion.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-1-form-completion.mp3",
  },
  {
    title: "Listening Task 2 / multiple choice",
    path: "audio/ielts-listening-sample-task-2-multiple-choice.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-2-multiple-choice.mp3",
  },
  {
    title: "Listening Task 3 / short answer",
    path: "audio/ielts-listening-sample-task-3-short-answer-questions.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-3-short-answer-questions.mp3",
  },
  {
    title: "Listening Task 4 / sentence completion",
    path: "audio/ielts-listening-sample-task-4-sentence-completion.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-4-sentence-completion.mp3",
  },
  {
    title: "Listening Task 5 / matching",
    path: "audio/ielts-listening-sample-task-5-matching.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-5-matching.mp3",
  },
  {
    title: "Listening Task 6 / matching",
    path: "audio/ielts-listening-sample-task-6-matching.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-6-matching.mp3",
  },
  {
    title: "Listening Task 7 / plan map diagram",
    path: "audio/ielts-listening-sample-task-7-plan-map-diagram-labelling.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-7-plan-map-diagram-labelling.mp3",
  },
  {
    title: "Listening Task 8 / note completion",
    path: "audio/ielts-listening-sample-task-8-note-completion.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-listening/ielts-listening-sample-task-8-note-completion.mp3",
  },
  {
    title: "Speaking Part 1 sample recording",
    path: "audio/ielts-speaking-part-1-sample-recording.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-speaking/ielts-speaking-part-1-sample-recording.mp3",
  },
  {
    title: "Speaking Part 2 sample recording",
    path: "audio/ielts-speaking-part-2-sample-recording.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-speaking/ielts-speaking-part-2-sample-recording.mp3",
  },
  {
    title: "Speaking Part 3 sample recording",
    path: "audio/ielts-speaking-part-3-sample-recording.mp3",
    sourceUrl: "https://ielts.org/cdn/ielts-sample-tests/ielts-speaking/ielts-speaking-part-3-sample-recording.mp3",
  },
] as const;

function loadPracticeNotes(): PracticeNotes {
  try {
    const raw = window.localStorage.getItem(PRACTICE_NOTES_KEY);
    if (raw === null) {
      return emptyPracticeNotes;
    }
    const parsed = JSON.parse(raw) as Partial<PracticeNotes>;
    return {
      writingTask1:
        typeof parsed.writingTask1 === "string" ? parsed.writingTask1 : "",
      writingTask2:
        typeof parsed.writingTask2 === "string" ? parsed.writingTask2 : "",
      speakingCue:
        typeof parsed.speakingCue === "string" ? parsed.speakingCue : "",
      speakingTranscript:
        typeof parsed.speakingTranscript === "string"
          ? parsed.speakingTranscript
          : "",
    };
  } catch {
    return emptyPracticeNotes;
  }
}

function countWords(text: string): number {
  return text.trim().length === 0 ? 0 : text.trim().split(/\s+/u).length;
}

function loadPrivateExternalPacks(): PrivateExternalPack[] {
  try {
    const raw = window.localStorage.getItem(PRIVATE_EXTERNAL_PACKS_KEY);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map((item): PrivateExternalPack | null => {
        if (typeof item !== "object" || item === null) {
          return null;
        }
        const pack = item as Partial<PrivateExternalPack>;
        if (
          typeof pack.id !== "string" ||
          typeof pack.title !== "string" ||
          typeof pack.sourceUrl !== "string" ||
          typeof pack.sourceText !== "string" ||
          typeof pack.answerKeyText !== "string" ||
          typeof pack.savedAt !== "string" ||
          typeof pack.questionCount !== "number"
        ) {
          return null;
        }
        return {
          id: pack.id,
          title: pack.title,
          sourceUrl: pack.sourceUrl,
          sourceText: pack.sourceText,
          questionCount: pack.questionCount,
          answerKeyText: pack.answerKeyText,
          savedAt: pack.savedAt,
        };
      })
      .filter((pack): pack is PrivateExternalPack => pack !== null);
  } catch {
    return [];
  }
}

function savePrivateExternalPacks(packs: PrivateExternalPack[]): void {
  window.localStorage.setItem(PRIVATE_EXTERNAL_PACKS_KEY, JSON.stringify(packs));
}

function messageFrom(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "练习暂时无法加载，请稍后重试。";
}

function createPracticeAttemptId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid !== undefined) {
    return uuid;
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/gu, (part) => {
    const random = Math.floor(Math.random() * 16);
    const value = part === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function saveDeviceRecord(
  submission: PracticeSubmissionResponse,
  answers: Answers,
  practiceSet: PracticeSetDetail,
): DevicePracticeRecord {
  return createDevicePracticeRecordStore().save({
    practice_id: submission.set_id,
    attempt_id: submission.attempt_id,
    submitted_at: submission.submitted_at,
    answers,
    question_results: submission.results.map((result) => ({
      question_id: result.question_id,
      task_type: result.task_type,
      correct: result.is_correct,
    })),
    correct: submission.correct_count,
    total: submission.question_count,
    title: practiceSet.title,
    skill: practiceSet.skill,
    marking_mode: "server_marked",
  });
}

function uploadSelfMarkedRecord(record: DevicePracticeRecord): void {
  void attemptApi.import([toAttemptImportRecord(record)]).catch(() => {
    // The local copy remains the offline retry source for the Progress page.
  });
}

export function PracticePage() {
  const catalogState = useCatalog();
  const [initialItemId, setInitialItemId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("item"),
  );
  const openedInitialDirect = useRef(false);
  const [sets, setSets] = useState<PracticeSetSummary[]>([]);
  const [activeSet, setActiveSet] = useState<PracticeSetDetail | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [submission, setSubmission] =
    useState<PracticeSubmissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [sourceViewerOpen, setSourceViewerOpen] = useState(false);
  const [activePersonalTool, setActivePersonalTool] =
    useState<PersonalToolId>("external");
  const pendingAttemptIdRef = useRef<string | null>(null);

  async function loadSets(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const response = await practiceApi.list({ signal });
      setSets(response.sets);
    } catch (loadError) {
      if (signal?.aborted !== true) {
        setError(messageFrom(loadError));
      }
    } finally {
      if (signal?.aborted !== true) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadSets(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (
      openedInitialDirect.current ||
      initialItemId?.startsWith("direct:") !== true
    ) {
      return;
    }

    const setId = initialItemId.slice("direct:".length);
    if (!sets.some((set) => set.set_id === setId)) {
      return;
    }

    openedInitialDirect.current = true;
    void openSet(setId);
  }, [initialItemId, sets]);

  async function openSet(setId: string) {
    setLoading(true);
    setError(null);
    setSubmission(null);
    setAnswers({});
    pendingAttemptIdRef.current = null;
    setStorageWarning(null);
    try {
      const response = await practiceApi.get(setId);
      setActiveSet(response.set);
    } catch (loadError) {
      setError(messageFrom(loadError));
    } finally {
      setLoading(false);
    }
  }

  function syncPracticeItemUrl(itemId: string | null) {
    const url = new URL(window.location.href);
    if (itemId === null) {
      url.searchParams.delete("item");
    } else {
      url.searchParams.set("item", itemId);
    }
    window.history.replaceState(window.history.state, "", url);
    setInitialItemId(itemId);
  }

  function returnToIndex() {
    setActiveSet(null);
    setAnswers({});
    setSubmission(null);
    pendingAttemptIdRef.current = null;
    setStorageWarning(null);
    setError(null);
    syncPracticeItemUrl(null);
  }

  function updateAnswer(questionId: string, response: string) {
    pendingAttemptIdRef.current = null;
    setAnswers((current) => ({ ...current, [questionId]: response }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeSet === null || submitting) {
      return;
    }

    setSubmitting(true);
    setError(null);
    setStorageWarning(null);
    try {
      const nextAttemptId =
        pendingAttemptIdRef.current ?? createPracticeAttemptId();
      pendingAttemptIdRef.current = nextAttemptId;
      const response = await practiceApi.submit(activeSet.set_id, {
        attempt_id: nextAttemptId,
        answers: activeSet.questions
          .map((question) => ({
            question_id: question.question_id,
            response: answers[question.question_id]?.trim() ?? "",
          }))
          .filter((answer) => answer.response.length > 0),
      });
      pendingAttemptIdRef.current = null;
      setSubmission(response);
      try {
        saveDeviceRecord(response, answers, activeSet);
      } catch {
        setStorageWarning("答案已核对，但本机记录保存失败。请检查浏览器存储设置。");
      }
      window.requestAnimationFrame(() => {
        document.getElementById("practice-result")?.focus();
      });
    } catch (submitError) {
      setError(messageFrom(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  const answeredCount = useMemo(
    () =>
      activeSet?.questions.filter(
        (question) => (answers[question.question_id]?.trim().length ?? 0) > 0,
      ).length ?? 0,
    [activeSet, answers],
  );

  if (loading && activeSet === null) {
    return (
      <div className="page page--practice">
        <section className="async-state" role="status">
          <p className="status-signal">正在加载练习</p>
        </section>
      </div>
    );
  }

  if (activeSet === null) {
    return (
      <div className="page page--practice">
        {error ? (
          <section className="async-state async-state--error" role="alert">
            <p className="status-signal">题组未能加载</p>
            <p>{error}</p>
            <button className="button button--quiet" type="button" onClick={() => void loadSets()}>
              重新加载
            </button>
          </section>
        ) : null}

        <PracticeQuestionBrowser
          directSets={sets}
          catalogItems={
            catalogState.status === "ready" ? catalogState.catalog.items : []
          }
          catalogStatus={catalogState.status}
          initialItemId={initialItemId}
          onOpenDirect={(setId) => {
            openedInitialDirect.current = true;
            syncPracticeItemUrl(`direct:${setId}`);
            void openSet(setId);
          }}
          onSelectionChange={syncPracticeItemUrl}
          onViewerStateChange={setSourceViewerOpen}
        />

        {!sourceViewerOpen ? (
          <details className="practice-tools">
            <summary>
              <span>个人工具</span>
              <span className="practice-tools__toggle" aria-hidden="true" />
            </summary>
            <div className="practice-tools__body">
              <div className="practice-tools__tabs" role="tablist" aria-label="个人工具">
                {personalToolOptions.map((tool) => (
                  <button
                    key={tool.id}
                    id={`practice-tool-tab-${tool.id}`}
                    type="button"
                    role="tab"
                    aria-controls={`practice-tool-panel-${tool.id}`}
                    aria-selected={activePersonalTool === tool.id}
                    tabIndex={activePersonalTool === tool.id ? 0 : -1}
                    onClick={() => setActivePersonalTool(tool.id)}
                  >
                    {tool.label}
                  </button>
                ))}
              </div>

              <div
                id="practice-tool-panel-external"
                className="practice-tools__panel"
                role="tabpanel"
                aria-labelledby="practice-tool-tab-external"
                hidden={activePersonalTool !== "external"}
              >
                <ExternalAnswerBuilder />
              </div>
              <div
                id="practice-tool-panel-own-material"
                className="practice-tools__panel"
                role="tabpanel"
                aria-labelledby="practice-tool-tab-own-material"
                hidden={activePersonalTool !== "own-material"}
              >
                <OwnMaterialAnswerSheet />
              </div>
              <div
                id="practice-tool-panel-ai-review"
                className="practice-tools__panel"
                role="tabpanel"
                aria-labelledby="practice-tool-tab-ai-review"
                hidden={activePersonalTool !== "ai-review"}
              >
                <AiReviewPanel />
              </div>
              <div
                id="practice-tool-panel-notebook"
                className="practice-tools__panel"
                role="tabpanel"
                aria-labelledby="practice-tool-tab-notebook"
                hidden={activePersonalTool !== "notebook"}
              >
                <SkillPracticeNotebook />
              </div>
            </div>
          </details>
        ) : null}
      </div>
    );
  }

  if (submission !== null) {
    return (
      <PracticeReview
        practiceSet={activeSet}
        submission={submission}
        storageWarning={storageWarning}
        onRestart={() => {
          setAnswers({});
          setSubmission(null);
          setStorageWarning(null);
          pendingAttemptIdRef.current = null;
        }}
        onBack={returnToIndex}
      />
    );
  }

  return (
    <div className="page page--practice">
      <nav className="practice-jump-nav" aria-label="练习区域快捷切换">
        <a href="#reading-passage">看原文</a>
        <a href="#answer-sheet">去答题</a>
      </nav>

      <header className="practice-paper-header">
        <button className="text-action" type="button" onClick={returnToIndex}>
          ← 返回练习列表
        </button>
        <h1>{activeSet.title}</h1>
        <p>{activeSet.instructions}</p>
        <dl>
          <div><dt>时间</dt><dd>{Math.round(activeSet.duration_seconds / 60)} 分钟</dd></div>
          <div><dt>题数</dt><dd>{activeSet.question_count}</dd></div>
          <div><dt>已答</dt><dd>{answeredCount}</dd></div>
        </dl>
      </header>

      {error ? (
        <section className="async-state async-state--error" role="alert">
          <p className="status-signal">提交未完成</p>
          <p>{error}</p>
        </section>
      ) : null}

      <form className="practice-workspace" onSubmit={(event) => void submit(event)}>
        <article
          className="reading-passage"
          id="reading-passage"
          aria-labelledby="passage-title"
        >
          <p className="eyebrow">Reading passage</p>
          <h2 id="passage-title">{activeSet.passage.title}</h2>
          {activeSet.passage.sections.map((section) => (
            <section key={section.section_label}>
              <h3>{section.section_label}</h3>
              <p>{section.text}</p>
            </section>
          ))}
        </article>

        <aside className="question-sheet" id="answer-sheet" aria-label="答题区">
          <header>
            <p>ANSWER SHEET</p>
            <span>{answeredCount} / {activeSet.question_count}</span>
          </header>
          {activeSet.questions.map((question) => (
            <QuestionField
              key={question.question_id}
              question={question}
              value={answers[question.question_id] ?? ""}
              onChange={(value) => updateAnswer(question.question_id, value)}
            />
          ))}
          <footer className="question-sheet__submit">
            <p>
              {activeSet.question_count - answeredCount > 0
                ? `还有 ${activeSet.question_count - answeredCount} 题未答；仍可提交。`
                : "已完成全部题目，可以提交核对。"}
            </p>
            <button className="button button--primary" type="submit" disabled={submitting}>
              {submitting ? "正在核对…" : "提交并核对答案"}
            </button>
          </footer>
        </aside>
      </form>
    </div>
  );
}

function PracticeCoveragePanel() {
  return (
    <section className="practice-coverage" aria-labelledby="practice-coverage-title">
      <header className="practice-coverage__header">
        <div>
          <p className="eyebrow">Coverage</p>
          <h2 id="practice-coverage-title">功能接入状态</h2>
        </div>
        <p>站内闭环优先；题源入口合法接入。</p>
      </header>
      <ol className="practice-coverage__list">
        {coverageRows.map((row) => (
          <li key={row.area} data-state={row.state}>
            <strong>{row.area}</strong>
            <span>
              {row.state === "connected"
                ? "已接入"
                : row.state === "partial"
                  ? "部分接入"
                  : "站外接入"}
            </span>
            <p>{row.available}</p>
            <small>{row.missing}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

function OpenSourceIntegrations() {
  return (
    <section className="open-source-integrations" aria-labelledby="oss-integrations-title">
      <header className="skill-notebook__header">
        <p className="eyebrow">Open-source integrations</p>
        <h2 id="oss-integrations-title">开源/公开项目状态</h2>
        <p>
          OpenIELTS-AI 评阅接口已接通；其余项目仅作为私有导入或结构参考，不将来源不清的题面提交到 Git。
        </p>
      </header>
      <ol>
        <li>
          <strong>OpenIELTS-AI</strong>
          <span>Writing / Speaking / Reading Review evaluator is connected through the Worker API.</span>
          <a href="https://github.com/Shpaldik/OpenIELTS-AI" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </li>
        <li>
          <strong>hefengxian/my-ielts</strong>
          <span>Useful resource structure; use as a private import/reference source because bundled content has no clear reusable license.</span>
          <a href="https://github.com/hefengxian/my-ielts" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </li>
        <li>
          <strong>zeeklog/IELTS</strong>
          <span>Large IELTS material archive; listed as private reference/import source only, not mirrored into this repository.</span>
          <a href="https://github.com/zeeklog/IELTS" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </li>
      </ol>
    </section>
  );
}

function OfficialSamplePack() {
  const [selectedDocumentPath, setSelectedDocumentPath] = useState<string>(
    officialDocuments[0].path,
  );
  const [selectedAudioPath, setSelectedAudioPath] = useState<string>(
    officialAudio[0].path,
  );
  const selectedDocument =
    officialDocuments.find((document) => document.path === selectedDocumentPath) ??
    officialDocuments[0];
  const selectedAudio =
    officialAudio.find((audio) => audio.path === selectedAudioPath) ??
    officialAudio[0];

  return (
    <section className="official-sample-pack" aria-labelledby="official-sample-pack-title">
      <header className="skill-notebook__header">
        <p className="eyebrow">Official source desk</p>
        <h2 id="official-sample-pack-title">IELTS.org 官方原件训练台</h2>
        <p>
          PDF 和音频直接从 IELTS.org 原站加载；本地与私有 Google Cloud
          只作为备用。阅读 PDF 共 46 页、听力 PDF 共 33 页，题目后附官方答案页。
        </p>
      </header>

      <div className="official-source-desk">
        <section className="official-source-desk__document">
          <div className="official-source-desk__toolbar">
            <label className="field">
              <span>官方 PDF</span>
              <select
                value={selectedDocumentPath}
                onChange={(event) => setSelectedDocumentPath(event.currentTarget.value)}
              >
                {officialDocuments.map((document) => (
                  <option key={document.path} value={document.path}>
                    {document.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="official-source-desk__links">
              <a href={selectedDocument.sourceUrl} target="_blank" rel="noreferrer">
                原站打开
              </a>
              <a
                href={`${OFFICIAL_LOCAL_BASE}/${selectedDocument.path}`}
                target="_blank"
                rel="noreferrer"
              >
                本地备用
              </a>
              <a
                href={`${OFFICIAL_CLOUD_BASE}/${selectedDocument.path}`}
                target="_blank"
                rel="noreferrer"
              >
                私有云备用
              </a>
            </div>
          </div>
          <iframe
            key={selectedDocument.sourceUrl}
            src={selectedDocument.sourceUrl}
            title={selectedDocument.title}
            loading="lazy"
          />
        </section>

        <section className="official-source-desk__audio">
          <label className="field">
            <span>官方录音</span>
            <select
              value={selectedAudioPath}
              onChange={(event) => setSelectedAudioPath(event.currentTarget.value)}
            >
              {officialAudio.map((audio) => (
                <option key={audio.path} value={audio.path}>
                  {audio.title}
                </option>
              ))}
            </select>
          </label>
          <audio key={selectedAudio.sourceUrl} controls preload="metadata">
            <source src={selectedAudio.sourceUrl} type="audio/mpeg" />
          </audio>
          <div className="official-source-desk__links">
            <a href={selectedAudio.sourceUrl} target="_blank" rel="noreferrer">
              原站音频
            </a>
            <a
              href={`${OFFICIAL_LOCAL_BASE}/${selectedAudio.path}`}
              target="_blank"
              rel="noreferrer"
            >
              本地备用
            </a>
            <a
              href={`${OFFICIAL_CLOUD_BASE}/${selectedAudio.path}`}
              target="_blank"
              rel="noreferrer"
            >
              私有云备用
            </a>
          </div>
        </section>
      </div>

      <div className="official-sample-pack__grid">
        <section>
          <h3>PDF documents</h3>
          <ol>
            {officialDocuments.map((document) => (
              <li key={document.path}>
                <strong>{document.title}</strong>
                <span>
                  <button
                    className="text-action"
                    type="button"
                    onClick={() => setSelectedDocumentPath(document.path)}
                  >
                    站内阅读
                  </button>
                  <a href={document.sourceUrl} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h3>Audio files</h3>
          <ol>
            {officialAudio.map((audio) => (
              <li key={audio.path}>
                <strong>{audio.title}</strong>
                <span>
                  <button
                    className="text-action"
                    type="button"
                    onClick={() => setSelectedAudioPath(audio.path)}
                  >
                    站内播放
                  </button>
                  <a href={audio.sourceUrl} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </section>
  );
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
      // The in-memory draft is still cleared when storage is blocked.
    }
    setStatus("已清空。");
  }

  return (
    <section className="skill-notebook" aria-labelledby="skill-notebook-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="skill-notebook-title">本机练习稿纸</h2>
        <p>
          用来承接官方或第三方题源的写作、口语练习。这里只保存文本证据，不给假分数。
        </p>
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

const aiReviewOptions: Array<{ value: AiReviewKind; label: string }> = [
  { value: "writing_task_2", label: "Writing Task 2" },
  { value: "speaking_transcript", label: "Speaking 文稿" },
  { value: "reading_mistake_review", label: "Reading 错题复盘" },
];

function AiReviewPanel() {
  const [kind, setKind] = useState<AiReviewKind>("writing_task_2");
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState("");
  const [review, setReview] = useState<AiReviewResponse | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitReview(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setStatus(null);
    setReview(null);
    try {
      const result = await aiReviewApi.review({
        kind,
        question,
        response,
      });
      setReview(result);
      setStatus("AI 批改已完成。");
    } catch (error) {
      setStatus(
        error instanceof ApiError
          ? error.message
          : "AI 批改未能完成。",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="ai-review-panel" aria-labelledby="ai-review-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="ai-review-title">AI 练习批改</h2>
        <p>
          用于写作、口语文本和阅读错题复盘。结果是训练反馈，不代表官方雅思成绩。
        </p>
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

function AiReviewReport({ review }: { review: AiReviewResponse }) {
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

  function updateAnswer(index: number, value: string): void {
    setAnswers((current) =>
      current.map((answer, currentIndex) =>
        currentIndex === index ? value : answer,
      ),
    );
    setResult(null);
    setMessage(null);
  }

  function savePrivatePack(): void {
    if (sourceTitle.trim().length === 0) {
      setMessage("请先填写题源名称。");
      return;
    }
    if (sourceText.trim().length === 0) {
      setMessage("请先粘贴题面、文章或题目文本。");
      return;
    }
    if (!validQuestionCount) {
      setMessage("题数必须是 1-40 之间的整数。");
      return;
    }
    if (answerKeyInput.trim().length === 0) {
      setMessage("请先填写答案键。");
      return;
    }

    try {
      parseOwnMaterialAnswerKey(answerKeyInput, questionCount);
      const now = new Date().toISOString();
      const pack: PrivateExternalPack = {
        id: createOwnMaterialPracticeId(
          `private ${sourceTitle} ${sourceUrl} ${now}`,
        ),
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
      setMessage(
        error instanceof Error ? error.message : "答案键无法识别，请检查后重试。",
      );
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
    if (sourceTitle.trim().length === 0) {
      setMessage("请先填写外部题源名称。");
      return;
    }
    if (!validQuestionCount) {
      setMessage("题数必须是 1-40 之间的整数。");
      return;
    }

    try {
      const answerKey = parseOwnMaterialAnswerKey(answerKeyInput, questionCount);
      const score = scoreOwnMaterialAnswers(answers, answerKey);
      setResult(score);
      const record = parseDevicePracticeRecord({
        practice_id: createOwnMaterialPracticeId(`external ${sourceTitle} ${sourceUrl}`),
        attempt_id: `external-${createPracticeAttemptId()}`,
        submitted_at: new Date().toISOString(),
        answers: Object.fromEntries(
          score.results.map((item) => [`q${item.number}`, item.learnerAnswer]),
        ),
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
      setMessage(
        savedLocally
          ? "已核对并保存。"
          : "已核对；本机保存失败，正在尝试云端同步。",
      );
    } catch (error) {
      setResult(null);
      setMessage(
        error instanceof Error ? error.message : "答案键无法识别，请检查后重试。",
      );
    }
  }

  return (
    <section className="external-answer-builder" aria-labelledby="external-answer-title">
      <header className="skill-notebook__header visually-hidden">
        <h2 id="external-answer-title">外部题源答题器</h2>
        <p>
          需要单独记录答案时，可把外站题源名称、链接、题数和答案键录入本站，生成答题格并保存结果。
        </p>
      </header>

      <form onSubmit={submitExternal}>
        <div className="external-answer-builder__setup">
          <label className="field">
            <span>题源名称</span>
            <input
              value={sourceTitle}
              maxLength={256}
              onChange={(event) => setSourceTitle(event.currentTarget.value)}
              placeholder="例如 British Council Reading Practice 01"
            />
          </label>
          <label className="field">
            <span>来源链接</span>
            <input
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.currentTarget.value)}
              placeholder="https://..."
            />
          </label>
          <label className="field">
            <span>题数</span>
            <input
              type="number"
              min={1}
              max={40}
              value={questionCountInput}
              onChange={(event) => resizeAnswers(event.currentTarget.value)}
            />
          </label>
        </div>

        <label className="field">
          <span>答案键，每行一题；多个可接受答案用 | 分隔</span>
          <textarea
            value={answerKeyInput}
            rows={8}
            onChange={(event) => {
              setAnswerKeyInput(event.currentTarget.value);
              setResult(null);
              setMessage(null);
            }}
            placeholder={"A\nTRUE|T\nurban heat island"}
          />
        </label>

        <label className="field">
          <span>题面 / 文章 / 选项（可选）</span>
          <textarea
            value={sourceText}
            rows={10}
            onChange={(event) => {
              setSourceText(event.currentTarget.value);
              setResult(null);
              setMessage(null);
            }}
            placeholder="粘贴题面、文章或选项"
          />
        </label>

        {validQuestionCount ? (
          <ol className="external-answer-builder__grid">
            {answers.map((answer, index) => (
              <li key={index}>
                <label>
                  <span>{index + 1}</span>
                  <input
                    value={answer}
                    onChange={(event) => updateAnswer(index, event.currentTarget.value)}
                    aria-label={`外部题源第 ${index + 1} 题答案`}
                  />
                </label>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="skill-notebook__actions">
          <button className="button button--quiet" type="button" onClick={savePrivatePack}>
            保存为本机题包
          </button>
          <button className="button button--primary" type="submit">
            核对并保存
          </button>
          {message !== null ? <p role="status">{message}</p> : null}
        </div>
      </form>

      {sourceText.trim().length > 0 ? (
        <article className="external-answer-builder__paper" aria-label="本机题面预览">
          <header>
            <h3>{sourceTitle.trim() || "未命名本机题包"}</h3>
          </header>
          <pre>{sourceText}</pre>
        </article>
      ) : null}

      {result !== null ? (
        <div className="external-answer-builder__result" role="status">
          <strong>{result.correct} / {result.total}</strong>
          <span>已核对</span>
        </div>
      ) : null}
      {savedPacks.length > 0 ? (
        <section className="private-pack-list" aria-labelledby="private-pack-list-title">
          <header>
            <h3 id="private-pack-list-title">已保存的本机题包</h3>
          </header>
          <ol>
            {savedPacks.map((pack) => (
              <li key={pack.id}>
                <div>
                  <strong>{pack.title}</strong>
                  <small>
                    {pack.questionCount} 题 / {new Date(pack.savedAt).toLocaleString()}
                  </small>
                  {pack.sourceUrl.length > 0 ? <span>{pack.sourceUrl}</span> : null}
                </div>
                <button className="button button--quiet" type="button" onClick={() => openPrivatePack(pack)}>
                  载入
                </button>
                <button className="text-action" type="button" onClick={() => deletePrivatePack(pack.id)}>
                  删除
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </section>
  );
}

function ResourceDirectory() {
  const [filter, setFilter] = useState<ResourceFilter>("all");
  const resources = useMemo(
    () =>
      STUDY_RESOURCES.filter(
        (resource) => filter === "all" || resource.category === filter,
      ),
    [filter],
  );

  return (
    <section className="resource-directory" aria-labelledby="resource-directory-title">
      <header className="skill-notebook__header">
        <p className="eyebrow">{STUDY_RESOURCES.length} 条综合资源</p>
        <h2 id="resource-directory-title">学习网站资源库</h2>
        <p>
          这是综合扩展目录，包含部分与知乎原文重复的入口；原文中筛出的 12
          个可练习网站已放在上方原站训练台。
        </p>
      </header>

      <div className="resource-directory__filters" aria-label="资源分类">
        {resourceFilters.map((option) => (
          <button
            key={option.value}
            className="filter-chip"
            type="button"
            data-active={filter === option.value ? "true" : "false"}
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <ol className="resource-directory__list">
        {resources.map((resource, index) => (
          <ResourceDirectoryItem
            key={resource.url}
            index={index + 1}
            resource={resource}
          />
        ))}
      </ol>
    </section>
  );
}

function ResourceDirectoryItem({
  index,
  resource,
}: {
  index: number;
  resource: StudyResource;
}) {
  return (
    <li>
      <span aria-hidden="true">{String(index).padStart(2, "0")}</span>
      <div>
        <a href={resource.url} target="_blank" rel="noreferrer">
          {resource.title}
        </a>
        <p>{resource.useFor}</p>
      </div>
      <small>
        {RESOURCE_CATEGORY_LABELS[resource.category]} / {resource.answerMode}
      </small>
    </li>
  );
}

function QuestionField({
  question,
  value,
  onChange,
}: {
  question: PracticeQuestion;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="question-field">
      <legend>
        <span>{question.number}</span>
        {question.prompt}
      </legend>
      {question.answer_limit ? <p>{question.answer_limit}</p> : null}
      {question.question_type === "gap_fill" ? (
        <input
          aria-label={`第 ${question.number} 题答案`}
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

function PracticeReview({
  practiceSet,
  submission,
  storageWarning,
  onRestart,
  onBack,
}: {
  practiceSet: PracticeSetDetail;
  submission: PracticeSubmissionResponse;
  storageWarning: string | null;
  onRestart: () => void;
  onBack: () => void;
}) {
  return (
    <div className="page page--practice practice-review">
      <header className="practice-result" id="practice-result" tabIndex={-1}>
        <p className="eyebrow">本次核对结果</p>
        <h1>{submission.correct_count} / {submission.question_count}</h1>
        <p>{practiceSet.title} · 正确率 {submission.accuracy_percent}%</p>
        {storageWarning ? <p className="field-error">{storageWarning}</p> : null}
        <div className="page-actions">
          <button className="button button--primary" type="button" onClick={onRestart}>重新练习</button>
          <button className="button button--quiet" type="button" onClick={onBack}>返回练习列表</button>
        </div>
      </header>

      <ol className="review-list">
        {submission.results.map((result) => (
          <li key={result.question_id} data-correct={result.is_correct ? "true" : "false"}>
            <header>
              <span>第 {result.number} 题</span>
              <strong>{result.is_correct ? "正确" : "需复习"}</strong>
            </header>
            <p className="review-list__prompt">{result.prompt}</p>
            <dl>
              <div><dt>你的答案</dt><dd>{result.learner_response || "未作答"}</dd></div>
              <div><dt>正确答案</dt><dd>{result.expected_answers.join(" / ")}</dd></div>
            </dl>
            <p>{result.explanation}</p>
            <p className="review-list__evidence">证据：{result.evidence}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
