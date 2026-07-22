import type { CatalogItem, CatalogSkill } from "../../shared/catalog";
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
  onOpenPractice: () => void;
}

const SKILL_INDEX: ReadonlyArray<{
  code: string;
  paper: string;
  skill: CatalogSkill;
}> = [
  { code: "L", paper: "Paper 01", skill: "listening" },
  { code: "R", paper: "Paper 02", skill: "reading" },
  { code: "W", paper: "Paper 03", skill: "writing" },
  { code: "S", paper: "Paper 04", skill: "speaking" },
];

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

function countCatalogSkills(items: CatalogItem[]): Record<CatalogSkill, number> {
  const counts: Record<CatalogSkill, number> = {
    listening: 0,
    reading: 0,
    writing: 0,
    speaking: 0,
  };

  for (const item of items) {
    counts[item.skill] += 1;
  }

  return counts;
}

export function TodayPage({ onOpenPractice }: TodayPageProps) {
  const catalogState = useCatalog();

  return (
    <div className="page page--today">
      <header className="page-header">
        <FolioMark number="01" label="TODAY" evidence={todayLabel()} />
        <div className="page-header__copy">
          <p className="eyebrow issue-kicker">Daily practice paper</p>
          <h1>今天，只完成一件有证据的事。</h1>
          <p>
            从一项短练习开始，提交后核对答案并留下错题记录。学习记录只保存在当前设备。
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
          skillCounts={countCatalogSkills(catalogState.catalog.items)}
          onOpenPractice={onOpenPractice}
        />
      ) : null}
    </div>
  );
}

function TodayRecommendation({
  item,
  total,
  officialTotal,
  skillCounts,
  onOpenPractice,
}: {
  item: CatalogItem | undefined;
  total: number;
  officialTotal: number;
  skillCounts: Record<CatalogSkill, number>;
  onOpenPractice: () => void;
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
      <section
        className="page-section recommendation recommendation--cover"
        aria-labelledby="today-recommendation"
      >
        <aside className="exam-cover-sheet" aria-label="今日练习答题纸信息">
          <div className="exam-cover-sheet__registration" aria-hidden="true">
            <span>+</span>
            <span>+</span>
          </div>
          <header className="exam-cover-sheet__header">
            <span>IELTS WORKBENCH</span>
            <span>LEARNER COPY</span>
          </header>
          <p className="exam-cover-sheet__paper">DAILY PAPER</p>
          <div className="exam-cover-sheet__candidate">
            <span>Candidate</span>
            <strong>CURRENT LEARNER</strong>
          </div>
          <dl className="exam-cover-sheet__facts">
            <div>
              <dt>Skill</dt>
              <dd>{skillLabels[item.skill]}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{formatDuration(item.duration_seconds)}</dd>
            </div>
            <div>
              <dt>Questions</dt>
              <dd>{item.question_count}</dd>
            </div>
            <div>
              <dt>Review</dt>
              <dd>{markingLabels[item.marking_mode]}</dd>
            </div>
          </dl>
          <p className="exam-cover-sheet__instruction">
            先作答，再留下复盘证据。
          </p>
        </aside>
        <div className="recommendation__body">
          <p className="recommendation__index">Cover exercise / 01</p>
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
            进入练习后直接作答；提交时自动核对客观题，并把本次记录保存在当前设备。
          </p>
          <div className="page-actions">
            <button className="button button--primary" type="button" onClick={onOpenPractice}>
              开始今日练习
            </button>
          </div>
        </div>
      </section>

      <section
        className="page-section study-ledger answer-sheet-index"
        aria-labelledby="library-evidence"
      >
        <header className="answer-sheet-index__header">
          <div>
            <p className="eyebrow">Answer sheet index</p>
            <h2 id="library-evidence">四科练习索引</h2>
          </div>
          <p>下列数字只代表可用材料，不代表完成进度。</p>
        </header>

        <ol className="answer-sheet__papers">
          {SKILL_INDEX.map(({ code, paper, skill }) => (
            <li className="answer-sheet__paper" key={skill} data-skill={skill}>
              <span className="answer-sheet__code" aria-hidden="true">
                {code}
              </span>
              <span className="answer-sheet__paper-name">
                <small>{paper}</small>
                <strong>{skillLabels[skill]}</strong>
              </span>
              <span className="answer-sheet__available">
                <strong>{skillCounts[skill]}</strong>
                <small>项可用</small>
              </span>
              <span className="answer-sheet__box" aria-hidden="true" />
            </li>
          ))}
        </ol>

        <footer className="answer-sheet-index__footer">
          <p>VERIFIED CATALOGUE / PUBLIC-SAFE EDITION</p>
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
        </footer>
      </section>
    </>
  );
}
