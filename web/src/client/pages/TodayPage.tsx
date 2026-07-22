import type { CatalogItem } from "../../shared/catalog";
import { FolioMark } from "../components/FolioMark";
import { SourceBadge } from "../components/SourceBadge";
import {
  formatDuration,
  formatPart,
  markingLabels,
  skillLabels,
} from "../catalog/format";
import { useCatalog } from "../catalog/useCatalog";

interface TodayPageProps {
  onOpenLibrary: () => void;
}

function recommendation(catalog: CatalogItem[]): CatalogItem | undefined {
  return catalog.find(
    (item) => item.exercise_id === "synthetic.academic.reading.short.v1",
  ) ?? catalog.find((item) => item.source_class === "synthetic");
}

function todayLabel(): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date());
}

export function TodayPage({ onOpenLibrary }: TodayPageProps) {
  const catalogState = useCatalog();

  return (
    <div className="page page--today">
      <header className="page-header">
        <FolioMark number="01" label="TODAY" evidence={todayLabel()} />
        <div className="page-header__copy">
          <p className="eyebrow">个人学习台</p>
          <h1>今天，只完成一件有证据的事。</h1>
          <p>
            从一项短诊断开始，完成后再决定下一步。当前不会虚构分数或进度。
          </p>
        </div>
      </header>

      {catalogState.status === "loading" ? (
        <section className="page-section" aria-label="正在加载今日练习">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      {catalogState.status === "error" ? (
        <section className="async-state" role="status">
          <p className="status-signal">未能连接题库</p>
          <p>{catalogState.error}</p>
          <button className="button button--quiet" type="button" onClick={catalogState.retry}>
            重新加载
          </button>
        </section>
      ) : null}

      {catalogState.status === "ready" ? (
        <TodayRecommendation
          item={recommendation(catalogState.catalog.items)}
          total={catalogState.catalog.items.length}
          officialTotal={catalogState.catalog.items.filter(
            (item) => item.source_class === "official_sample",
          ).length}
          onOpenLibrary={onOpenLibrary}
        />
      ) : null}
    </div>
  );
}

function TodayRecommendation({
  item,
  total,
  officialTotal,
  onOpenLibrary,
}: {
  item: CatalogItem | undefined;
  total: number;
  officialTotal: number;
  onOpenLibrary: () => void;
}) {
  if (!item) {
    return (
      <section className="async-state" role="status">
        <p className="status-signal">暂无推荐</p>
        <p>题库已连接，但没有可用的原创诊断。</p>
      </section>
    );
  }

  return (
    <>
      <section className="page-section recommendation" aria-labelledby="today-recommendation">
        <div className="recommendation__index" aria-hidden="true">
          01
        </div>
        <div className="recommendation__body">
          <div className="evidence-line">
            <SourceBadge sourceClass={item.source_class} />
            <span>{skillLabels[item.skill]}</span>
            <span>{formatPart(item.part)}</span>
          </div>
          <h2 id="today-recommendation">{item.title}</h2>
          <p className="recommendation__summary">
            {formatDuration(item.duration_seconds)} · {item.question_count} 题 · {markingLabels[item.marking_mode]}
          </p>
          <p>
            先阅读题面并记录答案。完整练习与保存流程会在同步工作区接入；当前目录只展示经过公开边界审查的内容。
          </p>
          <div className="page-actions">
            <button className="button button--primary" type="button" onClick={onOpenLibrary}>
              查看练习与题库
            </button>
          </div>
        </div>
      </section>

      <section className="page-section study-ledger" aria-labelledby="library-evidence">
        <div>
          <p className="eyebrow">已验证资源</p>
          <h2 id="library-evidence">一套目录，同一版权边界</h2>
        </div>
        <dl className="ledger-values">
          <div>
            <dt>可浏览练习</dt>
            <dd>{total}</dd>
          </div>
          <div>
            <dt>官方样题定位</dt>
            <dd>{officialTotal}</dd>
          </div>
          <div>
            <dt>技能覆盖</dt>
            <dd>4</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
