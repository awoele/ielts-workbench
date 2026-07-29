import { SourceBadge } from "../components/SourceBadge";
import { formatDuration, skillLabels } from "../catalog/format";
import {
  type DirectPracticeIndexItem,
  type PracticeIndexItem,
} from "../practice/question-index";
import { usePracticeInventory } from "../practice/usePracticeInventory";

export interface TodayPageProps {
  readonly onOpenPractice: (contentId: string) => void;
}

export const PREFERRED_TODAY_SET_ID =
  "original-reading-pocket-wetlands-v1";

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

export function TodayPage({ onOpenPractice }: TodayPageProps) {
  const inventory = usePracticeInventory();
  const recommendation = chooseTodayPractice(inventory.items);

  return (
    <div className="page page--today">
      {inventory.status === "loading" ? (
        <section className="today-state" aria-label="正在加载今日练习">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      {inventory.status === "error" ? (
        <section className="async-state" role="status">
          <p className="status-signal">今日练习暂时无法加载</p>
          <button
            className="button button--quiet"
            type="button"
            onClick={inventory.retry}
          >
            重新加载
          </button>
        </section>
      ) : null}

      {inventory.status !== "loading" && inventory.status !== "error" ? (
        <TodayRecommendation
          item={recommendation}
          onOpenPractice={onOpenPractice}
          onRetry={inventory.retry}
        />
      ) : null}
    </div>
  );
}

function TodayRecommendation({
  item,
  onOpenPractice,
  onRetry,
}: {
  item: DirectPracticeIndexItem | null;
  onOpenPractice: (contentId: string) => void;
  onRetry: () => void;
}) {
  if (item === null) {
    return (
      <section className="async-state" role="status">
        <p className="status-signal">今天没有可用练习</p>
        <button className="button button--quiet" type="button" onClick={onRetry}>
          重新加载
        </button>
      </section>
    );
  }

  const { set } = item;

  return (
    <section
      className="today-recommendation"
      aria-labelledby="today-recommendation-title"
    >
      <p className="today-recommendation__label">今日练习</p>
      <h1 id="today-recommendation-title">{set.title}</h1>

      <div className="today-recommendation__meta" aria-label="练习信息">
        <SourceBadge sourceClass={set.source_class} />
        <span>{skillLabels[set.skill]}</span>
        <span>{formatDuration(set.duration_seconds)}</span>
        <span>{set.question_count} 题</span>
        <span>自动核对</span>
      </div>

      <p className="today-recommendation__note">
        提交后核对答案并留下错题记录。
      </p>

      <button
        className="button button--primary today-recommendation__action"
        type="button"
        onClick={() => onOpenPractice(item.id)}
      >
        开始
      </button>
    </section>
  );
}
