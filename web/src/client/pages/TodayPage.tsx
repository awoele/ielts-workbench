import type { CatalogItem } from "../../shared/catalog";
import { SourceBadge } from "../components/SourceBadge";
import {
  formatDuration,
  formatPart,
  markingLabels,
  skillLabels,
} from "../catalog/format";
import { useCatalog } from "../catalog/useCatalog";

interface TodayPageProps {
  onOpenPractice: () => void;
}

function recommendation(catalog: CatalogItem[]): CatalogItem | undefined {
  return (
    catalog.find(
      (item) => item.exercise_id === "synthetic.academic.reading.short.v1",
    ) ?? catalog.find((item) => item.source_class === "synthetic")
  );
}

export function TodayPage({ onOpenPractice }: TodayPageProps) {
  const catalogState = useCatalog();

  return (
    <div className="page page--today">
      {catalogState.status === "loading" ? (
        <section className="today-state" aria-label="正在加载今日练习">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      {catalogState.status === "error" ? (
        <section className="async-state" role="status">
          <p className="status-signal">今日练习暂时无法加载</p>
          <button
            className="button button--quiet"
            type="button"
            onClick={catalogState.retry}
          >
            重新加载
          </button>
        </section>
      ) : null}

      {catalogState.status === "ready" ? (
        <TodayRecommendation
          item={recommendation(catalogState.catalog.items)}
          onOpenPractice={onOpenPractice}
        />
      ) : null}
    </div>
  );
}

function TodayRecommendation({
  item,
  onOpenPractice,
}: {
  item: CatalogItem | undefined;
  onOpenPractice: () => void;
}) {
  if (!item) {
    return (
      <section className="async-state" role="status">
        <p className="status-signal">今天没有可用练习</p>
      </section>
    );
  }

  return (
    <section
      className="today-recommendation"
      aria-labelledby="today-recommendation-title"
    >
      <p className="today-recommendation__label">今日练习</p>
      <h1 id="today-recommendation-title">{item.title}</h1>

      <div className="today-recommendation__meta" aria-label="练习信息">
        <SourceBadge sourceClass={item.source_class} />
        <span>{skillLabels[item.skill]}</span>
        <span>{formatPart(item.part)}</span>
        <span>{formatDuration(item.duration_seconds)}</span>
        <span>{item.question_count} 题</span>
        <span>{markingLabels[item.marking_mode]}</span>
      </div>

      <p className="today-recommendation__note">
        提交后核对答案，结果自动同步；答题原文只保存在当前设备。
      </p>

      <button
        className="button button--primary today-recommendation__action"
        type="button"
        onClick={onOpenPractice}
      >
        开始今日练习
      </button>
    </section>
  );
}
