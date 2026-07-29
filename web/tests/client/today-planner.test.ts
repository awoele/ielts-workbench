import { describe, expect, it } from "vitest";

import { practicePath } from "../../src/client/app/router";
import type {
  ContentRef,
  MistakeReviewItem,
  QueueItem,
  ReviewItem,
  StudySession,
  VocabularyReviewItem,
} from "../../src/client/study-loop/model";
import {
  buildTodayTasks,
  dueReviewPath,
  type TodayPlanInput,
} from "../../src/client/study-loop/today-planner";

const queuedContent: ContentRef = {
  contentId: "direct:queued-reading",
  kind: "exercise",
  title: "Queued reading",
  href: practicePath("direct:queued-reading"),
};

const diagnostic: ContentRef = {
  contentId: "direct:diagnostic-reading",
  kind: "exercise",
  title: "Diagnostic reading",
  href: practicePath("direct:diagnostic-reading"),
};

function session(
  id: string,
  contentId: string,
  updatedAt: string,
): StudySession {
  return {
    id,
    content: {
      contentId,
      kind: "exercise",
      title: `Session ${id}`,
      href: "/stale-session-link",
    },
    status: "active",
    answers: {},
    notes: "",
    position: {
      questionId: null,
      elapsedSeconds: 0,
      readingPercent: null,
    },
    startedAt: "2026-07-28T08:00:00.000Z",
    updatedAt,
    completedAt: null,
  };
}

function mistake(
  id: string,
  dueAt: string | null,
  status: "scheduled" | "completed" = "scheduled",
): MistakeReviewItem {
  return {
    id,
    kind: "mistake",
    title: `Mistake ${id}`,
    source: {
      kind: "attempt-question",
      attemptId: "attempt-01",
      contentId: "direct:reading-one",
      questionId: "q1",
      questionNumber: 1,
      taskType: "multiple_choice",
    },
    dueAt,
    createdAt: "2026-07-28T08:00:00.000Z",
    updatedAt: "2026-07-28T08:00:00.000Z",
    status,
    prompt: "Repository-authored synthetic prompt.",
    expectedAnswers: ["B"],
    explanation: "Synthetic explanation.",
    evidence: "Synthetic evidence.",
    errorType: "",
    improvementAction: "",
  };
}

function vocabulary(id: string, dueAt: string): VocabularyReviewItem {
  return {
    id,
    kind: "vocabulary",
    cardId: id,
    title: `Vocabulary ${id}`,
    source: { kind: "manual" },
    dueAt,
    state: "learning",
    successfulReviews: 0,
    createdAt: "2026-07-28T08:00:00.000Z",
    updatedAt: "2026-07-28T08:00:00.000Z",
  };
}

const queue: QueueItem[] = [
  {
    id: "queue-second",
    contentId: "direct:second",
    enqueuedAt: "2026-07-29T07:01:00.000Z",
    position: 1,
  },
  {
    id: "queue-first",
    contentId: queuedContent.contentId,
    enqueuedAt: "2026-07-29T07:00:00.000Z",
    position: 0,
  },
];

const dueReviewItems: ReviewItem[] = [
  vocabulary("vocabulary:b", "2026-07-29T07:00:00.000Z"),
  mistake("mistake:a", "2026-07-29T07:00:00.000Z"),
  mistake("mistake:completed", null, "completed"),
  vocabulary("vocabulary:future", "2026-07-30T07:00:00.000Z"),
];

const allSources: TodayPlanInput = {
  sessions: [
    session("older", "direct:old", "2026-07-29T06:00:00.000Z"),
    session("newer", "direct:resume-me", "2026-07-29T07:00:00.000Z"),
  ],
  dueReviewItems,
  queue,
  contentById: new Map([[queuedContent.contentId, queuedContent]]),
  coach: {
    practice_id: "coach-reading",
    title: "Coach reading",
    duration_minutes: 20,
    completion_condition: "Explain every answer with evidence.",
  },
  diagnostic,
  now: "2026-07-29T08:00:00.000Z",
};

describe("Today priority planner", () => {
  it("returns at most three tasks in the exact local-first priority", () => {
    const tasks = buildTodayTasks(allSources);

    expect(tasks.map((task) => task.kind)).toEqual([
      "resume-session",
      "due-review",
      "queue",
    ]);
    expect(tasks).toHaveLength(3);
    expect(tasks[0]).toMatchObject({
      title: "Session newer",
      href: practicePath("direct:resume-me"),
      actionLabel: "继续",
    });
    expect(tasks[2]).toMatchObject({
      title: "Queued reading",
      href: practicePath("direct:queued-reading"),
    });
  });

  it("groups only currently due items by due time then id", () => {
    const task = buildTodayTasks(allSources)[1]!;

    expect(task).toMatchObject({
      kind: "due-review",
      actionLabel: "复习 2 项",
      sourceIds: ["mistake:a", "vocabulary:b"],
      href: "/review?item=mistake%3Aa&item=vocabulary%3Ab",
    });
  });

  it("falls through queue, coach, then synthetic diagnostic without inventing evidence", () => {
    expect(
      buildTodayTasks({
        ...allSources,
        sessions: [],
        dueReviewItems: [],
      })[0]?.kind,
    ).toBe("queue");
    expect(
      buildTodayTasks({
        ...allSources,
        sessions: [],
        dueReviewItems: [],
        queue: [],
      })[0],
    ).toMatchObject({
      kind: "coach",
      href: practicePath("direct:coach-reading"),
      title: "Coach reading",
    });
    expect(
      buildTodayTasks({
        ...allSources,
        sessions: [],
        dueReviewItems: [],
        queue: [],
        coach: null,
      })[0],
    ).toMatchObject({
      kind: "diagnostic",
      href: diagnostic.href,
    });
  });

  it("keeps queue content visible before catalog metadata arrives", () => {
    const [task] = buildTodayTasks({
      ...allSources,
      sessions: [],
      dueReviewItems: [],
      contentById: new Map(),
      coach: null,
      diagnostic: null,
    });

    expect(task).toMatchObject({
      kind: "queue",
      href: practicePath("direct:queued-reading"),
    });
  });

  it("encodes repeated review item parameters without losing ids", () => {
    expect(dueReviewPath(["mistake:one", "card/two?three"])).toBe(
      "/review?item=mistake%3Aone&item=card%2Ftwo%3Fthree",
    );
    expect(dueReviewPath([])).toBe("/review");
  });
});
