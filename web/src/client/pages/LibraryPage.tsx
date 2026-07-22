import { useMemo, useState } from "react";

import type {
  CatalogItem,
  CatalogSkill,
  CatalogSourceClass,
} from "../../shared/catalog";
import {
  formatDuration,
  formatPart,
  markingLabels,
  skillLabels,
} from "../catalog/format";
import { useCatalog } from "../catalog/useCatalog";
import { FolioMark } from "../components/FolioMark";
import { SourceBadge } from "../components/SourceBadge";

type SkillFilter = "all" | CatalogSkill;
type SourceFilter = "all" | CatalogSourceClass;

const skillFilters: Array<{ value: SkillFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "listening", label: "听力" },
  { value: "reading", label: "阅读" },
  { value: "writing", label: "写作" },
  { value: "speaking", label: "口语" },
];

const sourceFilters: Array<{ value: SourceFilter; label: string }> = [
  { value: "all", label: "全部来源" },
  { value: "official_sample", label: "官方样题" },
  { value: "synthetic", label: "原创诊断" },
];

export function LibraryPage() {
  const catalogState = useCatalog();
  const [skill, setSkill] = useState<SkillFilter>("all");
  const [source, setSource] = useState<SourceFilter>("all");

  const items = useMemo(() => {
    if (catalogState.status !== "ready") {
      return [];
    }
    return catalogState.catalog.items.filter(
      (item) =>
        (skill === "all" || item.skill === skill) &&
        (source === "all" || item.source_class === source),
    );
  }, [catalogState, skill, source]);

  return (
    <div className="page page--library">
      <header className="page-header">
        <FolioMark
          number="02"
          label="LIBRARY"
          evidence={catalogState.status === "ready" ? `${items.length} / ${catalogState.catalog.items.length}` : "连接中"}
        />
        <div className="page-header__copy">
          <p className="eyebrow issue-kicker">Academic practice catalogue</p>
          <h1>题库不是堆叠，而是一份可追溯的索引。</h1>
          <p className="page-header__dek">
            原创诊断可直接阅读；题库目录只保留 IELTS.org 来源、页码与练习结构，不复制题面或答案；练习页可直接加载 IELTS.org 官方原件。
          </p>
          <div className="library-header__deck" aria-label="题库编排说明">
            <span>Academic</span>
            <span>4 skills</span>
            <span>Local records</span>
          </div>
        </div>
      </header>

      <section className="library-toolbar" aria-label="题库筛选">
        <div className="library-toolbar__heading" aria-hidden="true">
          <span>INDEX FILTERS</span>
          <span>按科目与来源缩小目录</span>
        </div>
        <FilterGroup
          legend="技能"
          value={skill}
          options={skillFilters}
          onChange={setSkill}
        />
        <FilterGroup
          legend="来源"
          value={source}
          options={sourceFilters}
          onChange={setSource}
        />
      </section>

      {catalogState.status === "loading" ? (
        <section className="page-section" aria-label="正在加载题库">
          {Array.from({ length: 5 }, (_, index) => (
            <div className="skeleton skeleton--library" key={index} />
          ))}
        </section>
      ) : null}

      {catalogState.status === "error" ? (
        <section className="async-state" role="status">
          <p className="status-signal">题库暂时离线</p>
          <p>{catalogState.error}</p>
          <button className="button button--quiet" type="button" onClick={catalogState.retry}>
            重新加载
          </button>
        </section>
      ) : null}

      {catalogState.status === "ready" ? (
        <section className="page-section library-results" aria-live="polite">
          <header className="library-results__header">
            <p className="results-count">当前显示 {items.length} 项</p>
            <p className="library-results__columns" aria-hidden="true">
              Source / Paper / Time / Review
            </p>
          </header>
          {items.length > 0 ? (
            <ol className="library-list">
              {items.map((item, index) => (
                <LibraryItem item={item} index={index + 1} key={item.exercise_id} />
              ))}
            </ol>
          ) : (
            <div className="async-state" role="status">
              <p className="status-signal">没有匹配项</p>
              <p>调整技能或来源筛选即可继续。</p>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

function FilterGroup<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="filter-group">
      <legend>{legend}</legend>
      <div className="filter-group__options">
        {options.map((option) => (
          <button
            className="filter-chip"
            data-active={option.value === value ? "true" : "false"}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            key={option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function LibraryItem({ item, index }: { item: CatalogItem; index: number }) {
  const official = item.source_class === "official_sample";

  return (
    <li
      className="library-item"
      data-skill={item.skill}
      data-source-class={item.source_class}
    >
      <span className="library-item__index" aria-hidden="true">
        {String(index).padStart(2, "0")}
      </span>
      <article className="library-item__body">
        <header className="library-item__rubric">
          <div className="evidence-line">
            <SourceBadge sourceClass={item.source_class} />
            <span>{skillLabels[item.skill]}</span>
            <span>{formatPart(item.part)}</span>
            <span>{formatDuration(item.duration_seconds)}</span>
          </div>
          <span className="library-item__paper" aria-hidden="true">
            {item.exam_variant.replaceAll("_", " ")}
          </span>
        </header>

        <div className="library-item__main">
          <h2>{item.title}</h2>
          <p className="library-item__meta">
            {item.question_count} 题 · {markingLabels[item.marking_mode]} · {item.task_type.replaceAll("_", " ")}
          </p>
        </div>

        <footer className="library-item__footer">
          {official ? (
            <div className="resource-links" aria-label={`${item.title} 官方资源`}>
              {item.resources.map((resource) => (
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  key={resource.asset_id}
                >
                  打开 IELTS 官方{resource.media_type.includes("pdf") ? "题目" : "音频"}
                  {resource.page_start
                    ? ` · 第 ${resource.page_start}${resource.page_end !== resource.page_start ? `–${resource.page_end}` : ""} 页`
                    : ""}
                </a>
              ))}
            </div>
          ) : (
            <details className="practice-preview">
              <summary>查看原创练习内容</summary>
              <div className="practice-preview__content">
                {item.content_blocks.map((block, blockIndex) => {
                  if (block.kind === "passage") {
                    return (
                      <article key={`${item.exercise_id}-${blockIndex}`}>
                        <h3>{block.title}</h3>
                        <p>{block.text}</p>
                      </article>
                    );
                  }
                  if (block.kind === "questions") {
                    return (
                      <ol key={`${item.exercise_id}-${blockIndex}`}>
                        {block.items.map((question) => (
                          <li key={question}>{question}</li>
                        ))}
                      </ol>
                    );
                  }
                  return <p key={`${item.exercise_id}-${blockIndex}`}>{block.text}</p>;
                })}
                <p className="privacy-note">
                  客观题由练习工作台自动核对；学习记录只保存在当前设备。
                </p>
              </div>
            </details>
          )}
        </footer>
      </article>
    </li>
  );
}
