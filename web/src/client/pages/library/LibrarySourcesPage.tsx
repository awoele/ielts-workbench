import { useEffect, useMemo, useState } from "react";

import { EditorialSectionHeader } from "../../components/editorial";
import {
  RESOURCE_CATEGORY_LABELS,
  STUDY_RESOURCES,
  type ResourceCategory,
  type StudyResource,
} from "../../practice/resource-directory";
import { LibrarySectionNav } from "./LibrarySectionNav";

type ResourceFilter = "all" | ResourceCategory;

const resourceFilters: ReadonlyArray<{
  readonly value: ResourceFilter;
  readonly label: string;
}> = [
  { value: "all", label: "全部" },
  ...Object.entries(RESOURCE_CATEGORY_LABELS).map(([value, label]) => ({
    value: value as ResourceCategory,
    label,
  })),
];

const SOURCE_PAGE_SIZE = 18;

export function LibrarySourcesPage() {
  const [resourceFilter, setResourceFilter] = useState<ResourceFilter>("all");
  const [resourceQuery, setResourceQuery] = useState("");
  const [resourcePage, setResourcePage] = useState(1);

  const visibleResources = useMemo(() => {
    const query = resourceQuery.trim().toLocaleLowerCase();
    return STUDY_RESOURCES.filter((resource) => {
      const matchesCategory =
        resourceFilter === "all" || resource.category === resourceFilter;
      const matchesQuery =
        query.length === 0 ||
        [resource.title, resource.owner, resource.useFor]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [resourceFilter, resourceQuery]);

  const resourcePageCount = Math.max(
    1,
    Math.ceil(visibleResources.length / SOURCE_PAGE_SIZE),
  );
  const pagedResources = visibleResources.slice(
    (resourcePage - 1) * SOURCE_PAGE_SIZE,
    resourcePage * SOURCE_PAGE_SIZE,
  );

  useEffect(() => setResourcePage(1), [resourceFilter, resourceQuery]);

  useEffect(() => {
    if (resourcePage > resourcePageCount) setResourcePage(resourcePageCount);
  }, [resourcePage, resourcePageCount]);

  return (
    <div className="page page--library page--library-sources editorial-index library-index">
      <EditorialSectionHeader
        eyebrow="Reference desks"
        title="来源"
        headingLevel={1}
        description="官方样题、练习网站与语言工具。"
      />
      <LibrarySectionNav current="sources" />

      <section className="library-source-desk" aria-labelledby="study-source-title">
        <EditorialSectionHeader
          id="study-source-title"
          eyebrow="IELTS & English"
          title="学习来源"
          headingLevel={2}
          description={`${STUDY_RESOURCES.length} 个官方、练习与语言参考入口。`}
        />

        <div className="library-source-controls">
          <label>
            <span className="visually-hidden">搜索题源网站</span>
            <input
              type="search"
              value={resourceQuery}
              aria-label="搜索题源网站"
              placeholder="搜索来源"
              onChange={(event) => setResourceQuery(event.currentTarget.value)}
            />
          </label>
          <div className="library-source-filters" aria-label="网站分类">
            {resourceFilters.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={resourceFilter === option.value}
                onClick={() => setResourceFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <p className="visually-hidden" role="status">
          {visibleResources.length} 个结果
        </p>
        {visibleResources.length === 0 ? (
          <div className="library-filter-empty" role="status">
            <strong>没有匹配网站</strong>
            <button
              type="button"
              onClick={() => {
                setResourceQuery("");
                setResourceFilter("all");
                setResourcePage(1);
              }}
            >
              清除筛选
            </button>
          </div>
        ) : (
          <ol className="library-source-list">
            {pagedResources.map((resource, index) => (
              <SourceItem
                key={resource.url}
                resource={resource}
                index={(resourcePage - 1) * SOURCE_PAGE_SIZE + index + 1}
              />
            ))}
          </ol>
        )}

        {resourcePageCount > 1 ? (
          <nav className="library-pagination" aria-label="题源网站分页">
            <button
              type="button"
              disabled={resourcePage === 1}
              onClick={() => setResourcePage((page) => Math.max(1, page - 1))}
            >
              上一页
            </button>
            <span>
              {resourcePage} / {resourcePageCount}
            </span>
            <button
              type="button"
              disabled={resourcePage === resourcePageCount}
              onClick={() =>
                setResourcePage((page) => Math.min(resourcePageCount, page + 1))
              }
            >
              下一页
            </button>
          </nav>
        ) : null}
      </section>
    </div>
  );
}

function SourceItem({
  resource,
  index,
}: {
  resource: StudyResource;
  index: number;
}) {
  return (
    <li>
      <span className="library-resource-index" aria-hidden="true">
        {String(index).padStart(2, "0")}
      </span>
      <article>
        <div className="library-resource-meta">
          <span>{RESOURCE_CATEGORY_LABELS[resource.category]}</span>
          <span>{resource.owner}</span>
        </div>
        <h3>{resource.title}</h3>
        <p>{resource.useFor}</p>
      </article>
      <a href={resource.url} target="_blank" rel="noopener noreferrer">
        打开网站
      </a>
    </li>
  );
}
