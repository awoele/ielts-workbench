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
import { navigate } from "../app/router";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecord,
} from "../practice/device-records";
import { PracticeCapabilityWorkspace } from "./practice/PracticeCapabilityWorkspace";
import { PracticeLanding } from "./practice/PracticeLanding";
import { PracticeResult } from "./practice/PracticeResult";
import { PracticeSession } from "./practice/PracticeSession";
import { PracticeSourceSession } from "./practice/PracticeSourceSession";

type Answers = Record<string, string>;

export interface PracticePageProps {
  readonly contentId: string | null;
}

export function PracticePage({ contentId }: PracticePageProps) {
  if (contentId === null) return <PracticeLanding />;
  if (contentId === "user-material") return <PracticeCapabilityWorkspace />;
  if (contentId.startsWith("direct:")) {
    const setId = contentId.slice("direct:".length);
    return setId.length > 0 ? (
      <DirectPracticeController key={setId} setId={setId} />
    ) : (
      <PracticeLanding unavailableContent />
    );
  }
  return <PracticeSourceSession contentId={contentId} />;
}

function DirectPracticeController({ setId }: { readonly setId: string }) {
  const [practiceSet, setPracticeSet] = useState<PracticeSetDetail | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [submission, setSubmission] = useState<PracticeSubmissionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requestVersion, setRequestVersion] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const pendingAttemptIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPracticeSet(null);
    setAnswers({});
    setSubmission(null);
    setStorageWarning(null);
    pendingAttemptIdRef.current = null;

    void practiceApi
      .get(setId)
      .then((response) => {
        if (active) setPracticeSet(response.set);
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
  }, [requestVersion, setId]);

  const answeredCount = useMemo(
    () =>
      practiceSet?.questions.filter(
        (question) => (answers[question.question_id]?.trim().length ?? 0) > 0,
      ).length ?? 0,
    [answers, practiceSet],
  );

  function updateAnswer(questionId: string, response: string): void {
    pendingAttemptIdRef.current = null;
    setAnswers((current) => ({ ...current, [questionId]: response }));
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (practiceSet === null || submitting) return;

    setSubmitting(true);
    setError(null);
    setStorageWarning(null);
    try {
      const nextAttemptId = pendingAttemptIdRef.current ?? createPracticeAttemptId();
      pendingAttemptIdRef.current = nextAttemptId;
      const response = await practiceApi.submit(practiceSet.set_id, {
        attempt_id: nextAttemptId,
        answers: practiceSet.questions
          .map((question) => ({
            question_id: question.question_id,
            response: answers[question.question_id]?.trim() ?? "",
          }))
          .filter((answer) => answer.response.length > 0),
      });
      pendingAttemptIdRef.current = null;
      setSubmission(response);
      try {
        saveDeviceRecord(response, answers, practiceSet);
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
        storageWarning={storageWarning}
        onRestart={() => {
          setAnswers({});
          setSubmission(null);
          setStorageWarning(null);
          setError(null);
          pendingAttemptIdRef.current = null;
        }}
        onReturnToLibrary={() => navigate("/library/practice")}
      />
    );
  }

  return (
    <PracticeSession
      practiceSet={practiceSet}
      answers={answers}
      answeredCount={answeredCount}
      error={error}
      submitting={submitting}
      onAnswerChange={updateAnswer}
      onSubmit={(event) => void submit(event)}
      onExit={() => navigate("/library/practice")}
    />
  );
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
