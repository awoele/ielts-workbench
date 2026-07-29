import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { attemptReviewPath } from "../../src/client/app/router";
import { PracticeResult } from "../../src/client/pages/practice/PracticeResult";
import {
  createReviewStore,
  type ReviewStore,
} from "../../src/client/review/review-store";
import type { StudyLoopStorage } from "../../src/client/study-loop/session-store";
import {
  createVocabularyWorkspaceStore,
  type VocabularyWorkspaceStorage,
} from "../../src/client/vocabulary/workspace";
import type {
  PracticeSetDetail,
  PracticeSubmissionResponse,
} from "../../src/shared/practice";

class MemoryStorage implements StudyLoopStorage, VocabularyWorkspaceStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const practiceSet: PracticeSetDetail = {
  set_id: "original-reading-pocket-wetlands-v1",
  revision: 1,
  slug: "pocket-wetlands",
  title: "Pocket Wetlands",
  description: "Synthetic practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 2,
  task_types: ["multiple_choice", "true_false_not_given"],
  instructions: "Read and answer.",
  passage: {
    title: "Pocket Wetlands",
    sections: [{ section_label: "A", text: "Passage text." }],
  },
  questions: [
    {
      question_id: "wetlands-q01",
      number: 1,
      task_type: "multiple_choice",
      question_type: "single_choice",
      prompt: "Which benefit is described?",
      options: [{ value: "A", label: "Cooling" }],
      answer_limit: null,
    },
    {
      question_id: "wetlands-q02",
      number: 2,
      task_type: "true_false_not_given",
      question_type: "true_false_not_given",
      prompt: "The wetland never needs irrigation.",
      options: [],
      answer_limit: null,
    },
  ],
};

const submission: PracticeSubmissionResponse = {
  schema_version: "practice-submission.v1",
  attempt_id: "attempt-01",
  set_id: practiceSet.set_id,
  submitted_at: "2026-07-29T08:00:00.000Z",
  answered_count: 2,
  question_count: 2,
  correct_count: 1,
  accuracy_percent: 50,
  results: [
    {
      question_id: "wetlands-q01",
      number: 1,
      task_type: "multiple_choice",
      prompt: "Which benefit is described?",
      learner_response: "A",
      normalized_response: "A",
      is_correct: true,
      expected_answers: ["A"],
      explanation: "Cooling is stated directly.",
      evidence: "Paragraph A.",
    },
    {
      question_id: "wetlands-q02",
      number: 2,
      task_type: "true_false_not_given",
      prompt: "The wetland never needs irrigation.",
      learner_response: "TRUE",
      normalized_response: "TRUE",
      is_correct: false,
      expected_answers: ["FALSE"],
      explanation: "The absolute claim is contradicted.",
      evidence: "Irrigation may be needed.",
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PracticeResult", () => {
  it("keeps the five result actions ordered and bridges only on explicit action", async () => {
    const storage = new MemoryStorage();
    const reviewStore = createReviewStore(
      storage,
      () => "2026-07-29T08:00:00.000Z",
    );
    const vocabularyStore = createVocabularyWorkspaceStore(storage);
    const navigate = vi.fn();
    const restart = vi.fn();
    const user = userEvent.setup();

    render(
      <PracticeResult
        practiceSet={practiceSet}
        submission={submission}
        reviewStore={reviewStore}
        vocabularyStore={vocabularyStore}
        storageWarning={null}
        onNavigate={navigate}
        onRestart={restart}
      />,
    );

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "复盘错题",
      "摘录词句",
      "完成本次复盘",
      "立即重做",
      "返回资料库",
    ]);
    expect(reviewStore.listMistakes()).toEqual([]);
    expect(vocabularyStore.load().cards).toEqual([]);

    await user.click(screen.getByRole("button", { name: "复盘错题" }));
    expect(reviewStore.listMistakes()).toHaveLength(1);
    expect(navigate).toHaveBeenCalledWith(attemptReviewPath("attempt-01"));

    await user.click(screen.getByRole("button", { name: "摘录词句" }));
    await user.selectOptions(screen.getByLabelText("摘录类型"), "phrase");
    await user.selectOptions(screen.getByLabelText("来源题目"), "wetlands-q02");
    await user.type(screen.getByLabelText("摘录内容"), "needs irrigation");
    await user.click(screen.getByRole("button", { name: "保存摘录" }));

    expect(vocabularyStore.load().cards).toMatchObject([
      {
        kind: "phrase",
        target: "needs irrigation",
        source: {
          kind: "attempt-question",
          attemptId: "attempt-01",
          contentId: "direct:original-reading-pocket-wetlands-v1",
          questionId: "wetlands-q02",
        },
      },
    ]);
  });

  it("does not navigate or claim a save when the mistake store fails", async () => {
    const failingReviewStore: ReviewStore = {
      listMistakes: () => [],
      getMistake: () => null,
      upsertMistakes: () => {
        throw new Error("review write failed");
      },
      updateMistakeNotes: () => {
        throw new Error("not used");
      },
      recordMistakeRedo: () => {
        throw new Error("not used");
      },
    };
    const navigate = vi.fn();
    const user = userEvent.setup();

    render(
      <PracticeResult
        practiceSet={practiceSet}
        submission={submission}
        reviewStore={failingReviewStore}
        vocabularyStore={createVocabularyWorkspaceStore(new MemoryStorage())}
        storageWarning={null}
        onNavigate={navigate}
        onRestart={() => undefined}
      />,
    );

    await user.click(screen.getByRole("button", { name: "复盘错题" }));

    expect(screen.getByRole("alert")).toHaveTextContent("错题未保存");
    expect(screen.queryByText("错题已保存")).not.toBeInTheDocument();
    expect(failingReviewStore.listMistakes()).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
  });
});
