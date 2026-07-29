import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type {
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../shared/practice";
import { ApiError, practiceApi } from "../api/client";
import { navigate, practicePath } from "../app/router";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecord,
  type DevicePracticeRecordStore,
} from "../practice/device-records";
import {
  createReviewStore,
  type ReviewStore,
} from "../review/review-store";
import {
  createStudySessionStore,
  type StudySessionStore,
} from "../study-loop/session-store";
import {
  createVocabularyWorkspaceStore,
  type VocabularyWorkspaceStore,
} from "../vocabulary/workspace";
import { PracticeCapabilityWorkspace } from "./practice/PracticeCapabilityWorkspace";
import { PracticeLanding } from "./practice/PracticeLanding";
import { PracticeResult } from "./practice/PracticeResult";
import { PracticeSession } from "./practice/PracticeSession";
import { PracticeSourceSession } from "./practice/PracticeSourceSession";

type Answers = Record<string, string>;

export interface PracticePageProps {
  readonly contentId: string | null;
  readonly sessionStore?: StudySessionStore;
  readonly deviceRecordStore?: DevicePracticeRecordStore;
  readonly reviewStore?: ReviewStore;
  readonly vocabularyStore?: VocabularyWorkspaceStore;
  readonly onNavigate?: (path: string) => void;
}

export function PracticePage({
  contentId,
  sessionStore,
  deviceRecordStore,
  reviewStore,
  vocabularyStore,
  onNavigate,
}: PracticePageProps) {
  if (contentId === null) return <PracticeLanding />;
  if (contentId === "user-material") return <PracticeCapabilityWorkspace />;
  if (contentId.startsWith("direct:")) {
    const setId = contentId.slice("direct:".length);
    return setId.length > 0 ? (
      <DirectPracticeController
        key={contentId}
        contentId={contentId}
        setId={setId}
        sessionStore={sessionStore}
        deviceRecordStore={deviceRecordStore}
        reviewStore={reviewStore}
        vocabularyStore={vocabularyStore}
        onNavigate={onNavigate}
      />
    ) : (
      <PracticeLanding unavailableContent />
    );
  }
  return <PracticeSourceSession contentId={contentId} />;
}

interface DirectPracticeControllerProps {
  readonly contentId: string;
  readonly setId: string;
  readonly sessionStore?: StudySessionStore;
  readonly deviceRecordStore?: DevicePracticeRecordStore;
  readonly reviewStore?: ReviewStore;
  readonly vocabularyStore?: VocabularyWorkspaceStore;
  readonly onNavigate?: (path: string) => void;
}

function DirectPracticeController({
  contentId,
  setId,
  sessionStore,
  deviceRecordStore,
  reviewStore,
  vocabularyStore,
  onNavigate,
}: DirectPracticeControllerProps) {
  const [activeSessionStore] = useState(
    () => sessionStore ?? createStudySessionStore(),
  );
  const [activeDeviceRecordStore] = useState(
    () => deviceRecordStore ?? createDevicePracticeRecordStore(),
  );
  const [activeReviewStore] = useState(
    () => reviewStore ?? createReviewStore(),
  );
  const [activeVocabularyStore] = useState(
    () => vocabularyStore ?? createVocabularyWorkspaceStore(),
  );
  const navigateTo = onNavigate ?? navigate;
  const [practiceSet, setPracticeSet] = useState<PracticeSetDetail | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [submission, setSubmission] =
    useState<PracticeSubmissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestVersion, setRequestVersion] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const answersRef = useRef<Answers>({});
  const sessionIdRef = useRef<string | null>(null);
  const pendingAttemptIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPracticeSet(null);
    setCurrentAnswers({}, answersRef, setAnswers);
    setSubmission(null);
    setStorageWarning(null);
    sessionIdRef.current = null;
    pendingAttemptIdRef.current = null;

    void practiceApi
      .get(setId)
      .then((response) => {
        if (!active) return;
        const nextPracticeSet = response.set;
        setPracticeSet(nextPracticeSet);
        try {
          const session =
            activeSessionStore.getByContentId(contentId) ??
            activeSessionStore.start(contentRef(contentId, nextPracticeSet));
          sessionIdRef.current = session.id;
          setCurrentAnswers(
            directAnswers(session.answers, nextPracticeSet),
            answersRef,
            setAnswers,
          );
        } catch {
          sessionIdRef.current = null;
          setStorageWarning(
            "本机练习进度未建立，草稿只保留在当前页面。",
          );
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(messageFrom(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeSessionStore, contentId, requestVersion, setId]);

  const answeredCount = useMemo(
    () =>
      practiceSet?.questions.filter(
        (question) => (answers[question.question_id]?.trim().length ?? 0) > 0,
      ).length ?? 0,
    [answers, practiceSet],
  );

  function updateAnswer(questionId: string, response: string): void {
    pendingAttemptIdRef.current = null;
    const nextAnswers = {
      ...answersRef.current,
      [questionId]: response,
    };
    setCurrentAnswers(nextAnswers, answersRef, setAnswers);

    const sessionId = sessionIdRef.current;
    if (sessionId === null) {
      setStorageWarning(
        "本机草稿未保存，请保持本页面开启。",
      );
      return;
    }
    try {
      activeSessionStore.saveProgress(sessionId, {
        answers: nextAnswers,
        notes: "",
        position: {
          questionId,
          elapsedSeconds: 0,
          readingPercent: null,
        },
      });
    } catch {
      setStorageWarning(
        "本机草稿未保存，请保持本页面开启。",
      );
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (practiceSet === null || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const nextAttemptId =
        pendingAttemptIdRef.current ?? createPracticeAttemptId();
      pendingAttemptIdRef.current = nextAttemptId;
      const currentAnswers = answersRef.current;
      const response = await practiceApi.submit(practiceSet.set_id, {
        attempt_id: nextAttemptId,
        answers: practiceSet.questions
          .map((question) => ({
            question_id: question.question_id,
            response: currentAnswers[question.question_id]?.trim() ?? "",
          }))
          .filter((answer) => answer.response.length > 0),
      });
      pendingAttemptIdRef.current = null;
      setSubmission(response);

      const warnings = storageWarning === null ? [] : [storageWarning];
      try {
        saveDeviceRecord(
          activeDeviceRecordStore,
          response,
          currentAnswers,
          practiceSet,
        );
      } catch {
        warnings.push(
          "答案已核对，但本机作答记录保存失败。",
        );
      }

      const sessionId = sessionIdRef.current;
      if (sessionId === null) {
        warnings.push(
          "答案已核对，但本机练习进度未完成归档。",
        );
      } else {
        try {
          activeSessionStore.complete(sessionId);
        } catch {
          warnings.push(
            "答案已核对，但本机练习进度未完成归档。",
          );
        }
      }
      setStorageWarning(uniqueWarnings(warnings));
      window.requestAnimationFrame(() => {
        document.getElementById("practice-result")?.focus();
      });
    } catch (submitError) {
      setError(messageFrom(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  function restart(): void {
    setCurrentAnswers({}, answersRef, setAnswers);
    setSubmission(null);
    setStorageWarning(null);
    setError(null);
    pendingAttemptIdRef.current = null;
    sessionIdRef.current = null;
    if (practiceSet === null) return;

    try {
      const session = activeSessionStore.start(contentRef(contentId, practiceSet));
      activeSessionStore.saveProgress(session.id, {
        answers: {},
        notes: "",
        position: {
          questionId: null,
          elapsedSeconds: 0,
          readingPercent: null,
        },
      });
      sessionIdRef.current = session.id;
    } catch {
      setStorageWarning(
        "本机练习进度未建立，草稿只保留在当前页面。",
      );
    }
  }

  if (loading) {
    return (
      <div className="page page--practice">
        <section className="async-state" role="status">
          <p className="status-signal">正在加载练习</p>
        </section>
      </div>
    );
  }

  if (practiceSet === null) {
    return (
      <div className="page page--practice practice-landing">
        <section className="async-state async-state--error" role="alert">
          <h1>练习不可用</h1>
          <p>{error ?? "这项内容已移除或暂时无法读取。"}</p>
          <div className="page-actions">
            <button
              className="button button--quiet"
              type="button"
              onClick={() => setRequestVersion((current) => current + 1)}
            >
              重新加载
            </button>
            <a className="button button--primary" href="/library/practice">
              返回练习库
            </a>
          </div>
        </section>
      </div>
    );
  }

  if (submission !== null) {
    return (
      <PracticeResult
        practiceSet={practiceSet}
        submission={submission}
        reviewStore={activeReviewStore}
        vocabularyStore={activeVocabularyStore}
        storageWarning={storageWarning}
        onNavigate={navigateTo}
        onRestart={restart}
      />
    );
  }

  return (
    <PracticeSession
      practiceSet={practiceSet}
      answers={answers}
      answeredCount={answeredCount}
      error={error}
      storageWarning={storageWarning}
      submitting={submitting}
      onAnswerChange={updateAnswer}
      onSubmit={(event) => void submit(event)}
      onExit={() => navigateTo("/library/practice")}
    />
  );
}

function contentRef(contentId: string, practiceSet: PracticeSetDetail) {
  return {
    contentId,
    kind: "exercise" as const,
    title: practiceSet.title,
    href: practicePath(contentId),
  };
}

function directAnswers(
  storedAnswers: Readonly<Record<string, string | string[]>>,
  practiceSet: PracticeSetDetail,
): Answers {
  const questionIds = new Set(
    practiceSet.questions.map((question) => question.question_id),
  );
  return Object.fromEntries(
    Object.entries(storedAnswers).filter(
      (entry): entry is [string, string] =>
        questionIds.has(entry[0]) && typeof entry[1] === "string",
    ),
  );
}

function setCurrentAnswers(
  next: Answers,
  ref: { current: Answers },
  setAnswers: (answers: Answers) => void,
): void {
  ref.current = next;
  setAnswers(next);
}

function uniqueWarnings(warnings: readonly string[]): string | null {
  const unique = [...new Set(warnings.filter((warning) => warning.length > 0))];
  return unique.length === 0 ? null : unique.join(" ");
}

function messageFrom(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "练习暂时无法加载，请稍后重试。";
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

function saveDeviceRecord(
  store: DevicePracticeRecordStore,
  submission: PracticeSubmissionResponse,
  answers: Answers,
  practiceSet: PracticeSetDetail,
): DevicePracticeRecord {
  return store.save({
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
