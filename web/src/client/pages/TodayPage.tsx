import type { MouseEvent } from "react";

import {
  navigate,
  resolveAppRoute,
} from "../app/router";
import { EvidenceIndex } from "../components/EvidenceIndex";
import { MediaFrame } from "../components/MediaFrame";
import {
  photoForPracticeItem,
  STUDY_PHOTOS,
} from "../media/study-photos";
import type { TodayTask } from "../study-loop/model";
import {
  chooseTodayPractice,
  useTodayPlan,
} from "../study-loop/useTodayPlan";

export { PREFERRED_TODAY_SET_ID } from "../study-loop/today-planner";
export { chooseTodayPractice };

export interface TodayPageProps {
  readonly onOpenPractice: (contentId: string) => void;
}

export function TodayPage({ onOpenPractice }: TodayPageProps) {
  const plan = useTodayPlan();
  const [primary, ...secondary] = plan.tasks;
  const primaryRoute = primary
    ? resolveAppRoute(primary.href).route
    : null;
  const primaryPhoto =
    primaryRoute?.id === "practice-content" &&
    primaryRoute.params.contentId
      ? photoForPracticeItem(primaryRoute.params.contentId, ["reading"])
      : STUDY_PHOTOS.today;

  const openTask = (
    event: MouseEvent<HTMLAnchorElement>,
    task: TodayTask,
  ): void => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    const route = resolveAppRoute(task.href).route;
    if (route.id === "practice-content" && route.params.contentId) {
      onOpenPractice(route.params.contentId);
      return;
    }
    navigate(task.href);
  };

  return (
    <div className="page page--today today-editorial">
      {primary ? (
        <section
          className="today-editorial__feature surface-card"
          aria-labelledby="today-recommendation-title"
          data-today-hero
        >
          <div className="today-editorial__feature-copy">
            <EvidenceIndex>今日重点</EvidenceIndex>
            <h1 id="today-recommendation-title">{primary.title}</h1>
            <p className="today-editorial__lead">
              从最重要的一项开始，完成后直接进入核对与复盘。
            </p>
            <a
              className="button button--primary today-editorial__action"
              href={primary.href}
              onClick={(event) => openTask(event, primary)}
            >
              {primary.actionLabel}
            </a>
          </div>

          <MediaFrame
            {...primaryPhoto}
            aspect="hero"
            className="today-editorial__media"
            eager
            label="Today visual"
          />

          {secondary.length > 0 ? (
            <ol className="today-editorial__secondary" aria-label="接下来">
              {secondary.map((task) => (
                <li className="surface-card" key={task.id}>
                  <span className="today-editorial__secondary-label">接下来</span>
                  <strong>{task.title}</strong>
                  <a
                    href={task.href}
                    onClick={(event) => openTask(event, task)}
                  >
                    {task.actionLabel} →
                  </a>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}

      {!primary &&
      (plan.cloudState === "loading" || plan.inventoryStatus === "loading") ? (
        <section className="today-state" aria-label="正在准备今日任务">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      {!primary &&
      plan.cloudState !== "loading" &&
      plan.inventoryStatus !== "loading" ? (
        <section className="async-state" role="status">
          <p className="status-signal">今日任务暂时无法载入</p>
          <button
            className="button button--quiet"
            type="button"
            onClick={plan.retry}
          >
            重新加载
          </button>
        </section>
      ) : null}
    </div>
  );
}
