import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AttemptReviewPage } from "../../src/client/pages/review/AttemptReviewPage";
import { ReviewHistoryPage } from "../../src/client/pages/review/ReviewHistoryPage";
import { ReviewIndexPage } from "../../src/client/pages/review/ReviewIndexPage";
import { ReviewMistakesPage } from "../../src/client/pages/review/ReviewMistakesPage";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecord,
} from "../../src/client/practice/device-records";
import { createReviewStore } from "../../src/client/review/review-store";
import type { MistakeReviewItem } from "../../src/client/study-loop/model";
import { createVocabularyWorkspaceStore } from "../../src/client/vocabulary/workspace";
import type { ProgressResponse } from "../../src/shared/attempts";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function localRecord(): DevicePracticeRecord {
  return {
    practice_id: "synthetic-reading-one",
    attempt_id: "attempt:one",
    submitted_at: "2026-07-29T08:00:00.000Z",
    answers: { q1: "FALSE", q2: "harbour" },
    question_results: [
      { question_id: "q1", task_type: "true_false_not_given", correct: false },
      { question_id: "q2", task_type: "short_answer", correct: true },
    ],
    correct: 1,
    total: 2,
    title: "Synthetic reading one",
    skill: "reading",
    marking_mode: "server_marked",
    received_at: "2026-07-29T08:00:01.000Z",
    server_sequence: 1,
  };
}

function cloudProgress(record = localRecord()): ProgressResponse {
  return {
    schema_version: "progress.v1",
    summary: {
      attempt_count: 1,
      correct: record.correct,
      total: record.total,
      accuracy_percent: 50,
    },
    recent_attempts: [
      {
        attempt_id: record.attempt_id,
        practice_id: record.practice_id,
        title: record.title ?? "Synthetic reading one",
        skill: "reading",
        marking_mode: "server_marked",
        submitted_at: record.submitted_at,
        received_at: record.received_at ?? "2026-07-29T08:00:01.000Z",
        server_sequence: record.server_sequence ?? 1,
        correct: record.correct,
        total: record.total,
        question_results: record.question_results.map((result) => ({
          question_id: result.question_id,
          task_type: result.task_type ?? null,
          correct: result.correct,
        })),
      },
    ],
    sync_sequence: 1,
    history_truncated: false,
    coach: {
      conclusion: "已有练习证据。",
      evidence: ["本次答对 1 / 2 题。"],
      priorities: ["复盘未答对题目。"],
      next_session: null,
    },
  };
}

function historyOptions(storage: Storage, record = localRecord()) {
  return {
    storage,
    loadPracticeTitles: async () => ({
      [record.practice_id]: record.title ?? "Synthetic reading one",
    }),
    syncAttempts: async () => ({ records: [record], syncSequence: 1 }),
    loadCloudProgress: async () => cloudProgress(record),
  };
}

function mistake(
  overrides: Partial<MistakeReviewItem> = {},
): MistakeReviewItem {
  return {
    id: "mistake:attempt:one:q1",
    kind: "mistake",
    title: "Synthetic reading one · Question 1",
    source: {
      kind: "attempt-question",
      attemptId: "attempt:one",
      contentId: "direct:synthetic-reading-one",
      questionId: "q1",
      questionNumber: 1,
      taskType: "true_false_not_given",
    },
    dueAt: "2026-07-30T08:00:00.000Z",
    createdAt: "2026-07-29T08:00:00.000Z",
    updatedAt: "2026-07-29T08:00:00.000Z",
    status: "scheduled",
    prompt: "The passage says the harbour was permanently closed.",
    expectedAnswers: ["FALSE"],
    explanation: "The closure was temporary.",
    evidence: "The final paragraph states that it reopened in June.",
    errorType: "",
    improvementAction: "",
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState(null, "", "/review/history");
});

describe("Review history pages", () => {
  it("opens an attempt from the history title using its exact deep route", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    createDevicePracticeRecordStore(storage).save(localRecord());

    render(<ReviewHistoryPage {...historyOptions(storage)} />);

    const attempt = await screen.findByRole("link", {
      name: "Synthetic reading one",
    });
    expect(attempt).toHaveAttribute(
      "href",
      "/review/history/attempt%3Aone",
    );
    await user.click(attempt);
    expect(window.location.pathname).toBe("/review/history/attempt%3Aone");
  });

  it("shows answer text only when the current device retained it", async () => {
    const storage = new MemoryStorage();
    createDevicePracticeRecordStore(storage).save(localRecord());
    const reviewStore = createReviewStore(
      storage,
      () => "2026-07-29T08:00:00.000Z",
    );
    reviewStore.upsertMistakes([mistake()]);

    render(
      <AttemptReviewPage
        attemptId="attempt:one"
        historyOptions={historyOptions(storage)}
        reviewStore={reviewStore}
      />,
    );

    expect(
      await screen.findByRole("heading", { name: "Synthetic reading one" }),
    ).toBeVisible();
    expect(screen.getByText("FALSE")).toBeVisible();
    expect(screen.getByText("harbour")).toBeVisible();
    expect(screen.getByText("未答对")).toBeVisible();
    expect(screen.getByText("答对")).toBeVisible();
    expect(screen.getByRole("heading", { name: "本机错题证据" })).toBeVisible();
    expect(screen.getByText("The closure was temporary.")).toBeVisible();
    expect(
      screen.queryByText("此设备没有保存作答原文"),
    ).not.toBeInTheDocument();
  });

  it("updates notes and completes a scheduled mistake through explicit actions", async () => {
    const user = userEvent.setup();
    const store = createReviewStore(
      new MemoryStorage(),
      () => "2026-07-29T08:00:00.000Z",
    );
    store.upsertMistakes([mistake()]);

    render(<ReviewMistakesPage reviewStore={store} />);

    expect(screen.getByText(mistake().prompt)).toBeVisible();
    await user.type(screen.getByLabelText("错因"), "忽略时间限定词");
    await user.type(
      screen.getByLabelText("下次怎么改"),
      "先圈出 temporary 与 permanently。",
    );
    await user.click(screen.getByRole("button", { name: "保存笔记" }));
    expect(store.getMistake(mistake().id)).toMatchObject({
      errorType: "忽略时间限定词",
      improvementAction: "先圈出 temporary 与 permanently。",
    });

    await user.click(screen.getByRole("button", { name: "重做答对" }));
    expect(store.getMistake(mistake().id)).toMatchObject({
      status: "completed",
      dueAt: null,
    });
    expect(screen.getByText("当前没有待复盘错题")).toBeVisible();
  });

  it("shows only due mistakes and cards on the Review index", () => {
    const storage = new MemoryStorage();
    const reviewStore = createReviewStore(
      storage,
      () => "2026-07-29T08:00:00.000Z",
    );
    reviewStore.upsertMistakes([
      mistake(),
      mistake({
        id: "mistake:future:q2",
        title: "Future mistake",
        dueAt: "2100-01-01T00:00:00.000Z",
        source: {
          ...mistake().source,
          questionId: "q2",
          questionNumber: 2,
        },
      }),
    ]);
    const vocabularyStore = createVocabularyWorkspaceStore(storage);
    vocabularyStore.addCards({
      material_id: null,
      source: { kind: "manual" },
      kind: "phrase",
      target: "carry out research",
      origin: "manual",
    });

    render(
      <ReviewIndexPage
        now="2099-01-01T00:00:00.000Z"
        reviewStore={reviewStore}
        vocabularyStore={vocabularyStore}
      />,
    );

    expect(screen.getByText("Synthetic reading one · Question 1")).toBeVisible();
    expect(screen.getByText("carry out research")).toBeVisible();
    expect(screen.queryByText("Future mistake")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /carry out research/u })).toHaveAttribute(
      "href",
      "/review/vocabulary",
    );
  });

  it("keeps cloud-only score and correctness while naming the absent answers", async () => {
    const storage = new MemoryStorage();
    const compact: DevicePracticeRecord = { ...localRecord(), answers: {} };

    render(
      <AttemptReviewPage
        attemptId="attempt:one"
        historyOptions={historyOptions(storage, compact)}
      />,
    );

    expect(await screen.findByText("1 / 2")).toBeVisible();
    expect(screen.getByText("此设备没有保存作答原文")).toBeVisible();
    expect(screen.getByText("未答对")).toBeVisible();
    expect(screen.getByText("答对")).toBeVisible();
    expect(screen.queryByText("FALSE")).not.toBeInTheDocument();
  });
});
