import type { MouseEvent } from "react";

import {
  navigate,
  resolveAppRoute,
} from "../app/router";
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
    <div className="page page--today">
      {primary ? (
        <section
          className="today-recommendation"
          aria-labelledby="today-recommendation-title"
        >
          <p className="today-recommendation__label">今日</p>
          <h1 id="today-recommendation-title">{primary.title}</h1>
          <a
            className="button button--primary today-recommendation__action"
            href={primary.href}
            role="button"
            onClick={(event) => openTask(event, primary)}
          >
            {primary.actionLabel}
          </a>

          {secondary.length > 0 ? (
            <ol className="today-recommendation__secondary" aria-label="接下来">
              {secondary.map((task) => (
                <li key={task.id}>
                  <span>{task.title}</span>
                  <a href={task.href} onClick={(event) => openTask(event, task)}>
                    {task.actionLabel}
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
