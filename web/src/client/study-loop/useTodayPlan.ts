import { useCallback, useEffect, useMemo, useState } from "react";

import type { ProgressResponse } from "../../shared/attempts";
import { attemptApi } from "../api/client";
import { loadFavoriteIds } from "../practice/favorites";
import type {
  DirectPracticeIndexItem,
  PracticeIndexItem,
} from "../practice/question-index";
import { usePracticeInventory } from "../practice/usePracticeInventory";
import { createReviewStore } from "../review/review-store";
import {
  createVocabularyWorkspaceStore,
} from "../vocabulary/workspace";
import {
  adaptPracticeIndexItem,
  adaptVocabularyCard,
} from "./adapters";
import type {
  ContentRef,
  QueueItem,
  ReviewItem,
  StudySession,
  TodayTask,
} from "./model";
import { createQueueStore } from "./queue-store";
import {
  createStudySessionStore,
  type StudyLoopStorage,
} from "./session-store";
import {
  buildTodayTasks,
  PREFERRED_TODAY_SET_ID,
} from "./today-planner";

export type TodayCloudState = "loading" | "ready" | "error";

export type TodayProgressLoader = (
  signal: AbortSignal,
) => Promise<ProgressResponse>;

export interface UseTodayPlanOptions {
  readonly storage?: StudyLoopStorage;
  readonly now?: () => string;
  readonly loadCloudProgress?: TodayProgressLoader;
}

export interface UseTodayPlanResult {
  readonly tasks: readonly TodayTask[];
  readonly cloudState: TodayCloudState;
  readonly inventoryStatus: ReturnType<
    typeof usePracticeInventory
  >["status"];
  readonly localReadError: boolean;
  readonly retry: () => void;
}

interface LocalTodaySnapshot {
  readonly sessions: readonly StudySession[];
  readonly reviewItems: readonly ReviewItem[];
  readonly queue: readonly QueueItem[];
  readonly readError: boolean;
}

function defaultNow(): string {
  return new Date().toISOString();
}

function defaultProgressLoader(signal: AbortSignal): Promise<ProgressResponse> {
  return attemptApi.progress({ signal });
}

function readLocalSnapshot(
  storage: StudyLoopStorage | undefined,
): LocalTodaySnapshot {
  const sessions: StudySession[] = [];
  const reviewItems: ReviewItem[] = [];
  const queue: QueueItem[] = [];
  let readError = false;

  try {
    sessions.push(...createStudySessionStore(storage).listActive());
  } catch {
    readError = true;
  }
  try {
    reviewItems.push(...createReviewStore(storage).listMistakes());
  } catch {
    readError = true;
  }
  try {
    const vocabulary = createVocabularyWorkspaceStore(storage).load();
    reviewItems.push(...vocabulary.cards.map(adaptVocabularyCard));
  } catch {
    readError = true;
  }
  try {
    queue.push(...createQueueStore(storage).list());
  } catch {
    readError = true;
  }

  return { sessions, reviewItems, queue, readError };
}

export function chooseTodayPractice(
  items: readonly PracticeIndexItem[],
): DirectPracticeIndexItem | null {
  const directItems = items.filter(
    (item): item is DirectPracticeIndexItem => item.kind === "direct",
  );
  return (
    directItems.find(
      (item) => item.set.set_id === PREFERRED_TODAY_SET_ID,
    ) ??
    directItems[0] ??
    null
  );
}

export function useTodayPlan(
  options: UseTodayPlanOptions = {},
): UseTodayPlanResult {
  const {
    storage,
    now = defaultNow,
    loadCloudProgress = defaultProgressLoader,
  } = options;
  const inventory = usePracticeInventory();
  const [localRevision, setLocalRevision] = useState(0);
  const local = useMemo(
    () => readLocalSnapshot(storage),
    [localRevision, storage],
  );
  const [coach, setCoach] = useState<
    ProgressResponse["coach"]["next_session"]
  >(null);
  const [cloudState, setCloudState] =
    useState<TodayCloudState>("loading");
  const [cloudRevision, setCloudRevision] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const refreshLocal = (): void => setLocalRevision((value) => value + 1);
    window.addEventListener("storage", refreshLocal);
    window.addEventListener("focus", refreshLocal);
    return () => {
      window.removeEventListener("storage", refreshLocal);
      window.removeEventListener("focus", refreshLocal);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setCloudState("loading");
    setCoach(null);
    void loadCloudProgress(controller.signal)
      .then((progress) => {
        if (controller.signal.aborted) return;
        setCoach(progress.coach.next_session);
        setCloudState("ready");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCoach(null);
        setCloudState("error");
      });
    return () => controller.abort();
  }, [cloudRevision, loadCloudProgress]);

  const queuedIds = useMemo(
    () => new Set(local.queue.map((item) => item.contentId)),
    [local.queue],
  );
  const savedIds = useMemo(
    () => new Set(loadFavoriteIds(storage)),
    [localRevision, storage],
  );
  const content = useMemo(
    () =>
      inventory.items.map((item) =>
        adaptPracticeIndexItem(item, { savedIds, queuedIds }),
      ),
    [inventory.items, queuedIds, savedIds],
  );
  const contentById = useMemo(
    () =>
      new Map<string, ContentRef>(
        content.map((item) => [item.contentId, item]),
      ),
    [content],
  );
  const diagnostic = useMemo(() => {
    const item = chooseTodayPractice(inventory.items);
    return item === null
      ? null
      : adaptPracticeIndexItem(item, { savedIds, queuedIds });
  }, [inventory.items, queuedIds, savedIds]);
  const tasks = useMemo(
    () =>
      buildTodayTasks({
        sessions: local.sessions,
        dueReviewItems: local.reviewItems,
        queue: local.queue,
        contentById,
        coach,
        diagnostic,
        now: now(),
      }),
    [coach, contentById, diagnostic, local, now],
  );

  const retry = useCallback(() => {
    setLocalRevision((value) => value + 1);
    setCloudRevision((value) => value + 1);
    inventory.retry();
  }, [inventory.retry]);

  return {
    tasks,
    cloudState,
    inventoryStatus: inventory.status,
    localReadError: local.readError,
    retry,
  };
}
