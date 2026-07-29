import type { CoachNextSession } from "../../shared/attempts";
import { practicePath } from "../app/router";
import type {
  ContentRef,
  QueueItem,
  ReviewItem,
  StudySession,
  TodayTask,
} from "./model";

export const PREFERRED_TODAY_SET_ID =
  "original-reading-pocket-wetlands-v1";

export interface TodayPlanInput {
  readonly sessions: readonly StudySession[];
  readonly dueReviewItems: readonly ReviewItem[];
  readonly queue: readonly QueueItem[];
  readonly contentById: ReadonlyMap<string, ContentRef>;
  readonly coach: CoachNextSession | null;
  readonly diagnostic: ContentRef | null;
  readonly now: string;
}

export function dueReviewPath(reviewIds: readonly string[]): string {
  if (reviewIds.length === 0) return "/review";
  const search = new URLSearchParams();
  for (const reviewId of reviewIds) search.append("item", reviewId);
  return `/review?${search.toString()}`;
}

function newestActiveSessionTask(
  sessions: readonly StudySession[],
): TodayTask | null {
  const session = sessions
    .filter((candidate) => candidate.status === "active")
    .sort((left, right) => {
      const timeDifference = right.updatedAt.localeCompare(left.updatedAt);
      return timeDifference !== 0
        ? timeDifference
        : right.id.localeCompare(left.id);
    })[0];
  if (session === undefined) return null;

  return {
    id: `today:resume:${session.id}`,
    kind: "resume-session",
    priority: 1,
    title: session.content.title,
    actionLabel: "继续",
    href: practicePath(session.content.contentId),
    sourceIds: [session.id],
  };
}

function isCompletedReview(item: ReviewItem): boolean {
  return (
    (item.kind === "mistake" || item.kind === "feedback") &&
    item.status === "completed"
  );
}

function dueReviewTask(
  reviewItems: readonly ReviewItem[],
  now: string,
): TodayTask | null {
  const nowMilliseconds = Date.parse(now);
  if (!Number.isFinite(nowMilliseconds)) return null;

  const due = reviewItems
    .filter(
      (item) =>
        !isCompletedReview(item) &&
        item.dueAt !== null &&
        Number.isFinite(Date.parse(item.dueAt)) &&
        Date.parse(item.dueAt) <= nowMilliseconds,
    )
    .sort((left, right) => {
      const dueDifference = Date.parse(left.dueAt!) - Date.parse(right.dueAt!);
      return dueDifference !== 0
        ? dueDifference
        : left.id.localeCompare(right.id);
    });
  if (due.length === 0) return null;

  const reviewIds = due.map((item) => item.id);
  return {
    id: "today:due-review",
    kind: "due-review",
    priority: 2,
    title: `${due.length} 项到期复习`,
    actionLabel: `复习 ${due.length} 项`,
    href: dueReviewPath(reviewIds),
    sourceIds: reviewIds,
  };
}

function firstQueueTask(
  queue: readonly QueueItem[],
  contentById: ReadonlyMap<string, ContentRef>,
): TodayTask | null {
  const item = [...queue].sort((left, right) => {
    const positionDifference = left.position - right.position;
    if (positionDifference !== 0) return positionDifference;
    const timeDifference = left.enqueuedAt.localeCompare(right.enqueuedAt);
    return timeDifference !== 0
      ? timeDifference
      : left.id.localeCompare(right.id);
  })[0];
  if (item === undefined) return null;

  const content = contentById.get(item.contentId);
  return {
    id: `today:queue:${item.id}`,
    kind: "queue",
    priority: 3,
    title: content?.title ?? "稍后练习",
    actionLabel: "开始",
    href: content?.href ?? practicePath(item.contentId),
    sourceIds: [item.id],
  };
}

function coachTask(coach: CoachNextSession | null): TodayTask | null {
  if (coach === null) return null;
  const contentId = coach.practice_id.startsWith("direct:")
    ? coach.practice_id
    : `direct:${coach.practice_id}`;
  return {
    id: `today:coach:${coach.practice_id}`,
    kind: "coach",
    priority: 4,
    title: coach.title,
    actionLabel: "开始",
    href: practicePath(contentId),
    sourceIds: [contentId],
  };
}

function diagnosticTask(diagnostic: ContentRef | null): TodayTask | null {
  if (diagnostic === null) return null;
  return {
    id: `today:diagnostic:${diagnostic.contentId}`,
    kind: "diagnostic",
    priority: 5,
    title: diagnostic.title,
    actionLabel: "开始",
    href: diagnostic.href,
    sourceIds: [diagnostic.contentId],
  };
}

export function buildTodayTasks(input: TodayPlanInput): TodayTask[] {
  return [
    newestActiveSessionTask(input.sessions),
    dueReviewTask(input.dueReviewItems, input.now),
    firstQueueTask(input.queue, input.contentById),
    coachTask(input.coach),
    diagnosticTask(input.diagnostic),
  ]
    .filter((task): task is TodayTask => task !== null)
    .slice(0, 3);
}
