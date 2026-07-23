import { useCallback, useEffect, useMemo, useState } from "react";

import type { PracticeSetSummary } from "../../shared/practice";
import { practiceApi } from "../api/client";
import { skillLabels } from "../catalog/format";
import { useCatalog } from "../catalog/useCatalog";
import {
  removeFavoriteId,
  usePracticeFavorites,
} from "../practice/favorites";
import {
  LEARNING_TOOLS,
  LEARNING_TOOL_STATUS_LABELS,
} from "../practice/learning-tools";
import { LIVE_PRACTICE_ITEMS } from "../practice/live-practice-items";
import {
  buildPracticeIndex,
  type PracticeIndexItem,
} from "../practice/question-index";
import {
  RESOURCE_CATEGORY_LABELS,
  STUDY_RESOURCES,
  type ResourceCategory,
  type StudyResource,
} from "../practice/resource-directory";

type LibraryView = "sources" | "tools" | "favorites";
type ResourceFilter = "all" | ResourceCategory;

type PracticeSetsState =
  | { status: "loading"; sets: PracticeSetSummary[] }
  | { status: "ready"; sets: PracticeSetSummary[] }
  | { status: "error"; sets: PracticeSetSummary[] };

const libraryViews: Array<{ id: LibraryView; label: string }> = [
  { id: "sources", label: "题源网站" },
  { id: "tools", label: "学习工具" },
  { id: "favorites", label: "我的收藏" },
];

const resourceFilters: Array<{ value: ResourceFilter; label: string }> = [
  { value: "all", label: "全部" },
  ...Object.entries(RESOURCE_CATEGORY_LABELS).map(([value, label]) => ({
    value: value as ResourceCategory,
    label,
  })),
];

const SOURCE_PAGE_SIZE = 18;

export function LibraryPage() {
  const catalogState = useCatalog();
  const { favoriteIds, removeFavorite } = usePracticeFavorites();
  const [activeView, setActiveView] = useState<LibraryView>("sources");
  const [resourceFilter, setResourceFilter] =
    useState<ResourceFilter>("all");
  const [resourceQuery, setResourceQuery] = useState("");
  const [resourcePage, setResourcePage] = useState(1);
  const [requestVersion, setRequestVersion] = useState(0);
  const [setsState, setSetsState] = useState<PracticeSetsState>({
    status: "loading",
    sets: [],
  });

  useEffect(() => {
    const controller = new AbortController();
    setSetsState({ status: "loading", sets: [] });

    void practiceApi
      .list({ signal: controller.signal })
      .then((response) => {
        setSetsState({ status: "ready", sets: response.sets });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSetsState({ status: "error", sets: [] });
        }
      });

    return () => controller.abort();
  }, [requestVersion]);

  const allItems = useMemo(
    () =>
      buildPracticeIndex(
        setsState.sets,
        catalogState.status === "ready" ? catalogState.catalog.items : [],
        LIVE_PRACTICE_ITEMS,
      ),
    [catalogState, setsState.sets],
  );
  const favoriteItems = useMemo(() => {
    const itemsById = new Map(allItems.map((item) => [item.id, item] as const));
    return favoriteIds
      .map((id) => itemsById.get(id))
      .filter((item): item is PracticeIndexItem => item !== undefined);
  }, [allItems, favoriteIds]);
  const unavailableFavoriteIds = useMemo(() => {
    const availableIds = new Set(allItems.map((item) => item.id));
    return favoriteIds.filter((id) => !availableIds.has(id));
  }, [allItems, favoriteIds]);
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

  useEffect(() => {
    setResourcePage(1);
  }, [resourceFilter, resourceQuery]);

  useEffect(() => {
    if (resourcePage > resourcePageCount) {
      setResourcePage(resourcePageCount);
    }
  }, [resourcePage, resourcePageCount]);

  const loading =
    favoriteIds.length > 0 &&
    (catalogState.status === "loading" || setsState.status === "loading");
  const failed =
    catalogState.status === "error" || setsState.status === "error";
  const retry = useCallback(() => {
    if (catalogState.status === "error") {
      catalogState.retry();
    }
    setRequestVersion((version) => version + 1);
  }, [catalogState]);
  const clearUnavailable = useCallback(() => {
    for (const id of unavailableFavoriteIds) {
      removeFavoriteId(id);
    }
  }, [unavailableFavoriteIds]);
  const visibleFavoriteCount = loading
    ? favoriteIds.length
    : favoriteItems.length;

  const countForView = (view: LibraryView): number => {
    if (view === "sources") {
      return STUDY_RESOURCES.length;
    }
    if (view === "tools") {
      return LEARNING_TOOLS.length;
    }
    return visibleFavoriteCount;
  };

  return (
    <div className="page page--library">
      <header className="saved-page-header">
        <h1>资料库</h1>
      </header>

      <div className="library-view-tabs" role="tablist" aria-label="资料库内容">
        {libraryViews.map((view) => (
          <button
            key={view.id}
            id={`library-tab-${view.id}`}
            type="button"
            role="tab"
            aria-controls={`library-panel-${view.id}`}
            aria-selected={activeView === view.id}
            tabIndex={activeView === view.id ? 0 : -1}
            onClick={() => setActiveView(view.id)}
          >
            <span>{view.label}</span>
            <small>{countForView(view.id)}</small>
          </button>
        ))}
      </div>

      <section
        id="library-panel-sources"
        className="library-panel library-panel--sources"
        role="tabpanel"
        aria-labelledby="library-tab-sources"
        hidden={activeView !== "sources"}
      >
        <header className="library-panel__header">
          <h2>题源网站</h2>
          <p>{STUDY_RESOURCES.length} 个</p>
        </header>

        <div className="library-source-controls">
          <label>
            <span className="visually-hidden">搜索题源网站</span>
            <input
              type="search"
              value={resourceQuery}
              aria-label="搜索题源网站"
              placeholder="搜索"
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

        <div className="library-panel__count" role="status">
          <span>{visibleResources.length} 个结果</span>
          <span>
            {resourcePage} / {resourcePageCount}
          </span>
        </div>
        <ol className="library-source-list">
          {pagedResources.map((resource, index) => (
            <SourceItem
              key={resource.url}
              index={(resourcePage - 1) * SOURCE_PAGE_SIZE + index + 1}
              resource={resource}
            />
          ))}
        </ol>
        {resourcePageCount > 1 ? (
          <nav className="library-pagination" aria-label="题源网站分页">
            <button
              type="button"
              disabled={resourcePage === 1}
              onClick={() => setResourcePage((page) => Math.max(1, page - 1))}
            >
              上一页
            </button>
            <button
              type="button"
              disabled={resourcePage === resourcePageCount}
              onClick={() =>
                setResourcePage((page) =>
                  Math.min(resourcePageCount, page + 1),
                )
              }
            >
              下一页
            </button>
          </nav>
        ) : null}
      </section>

      <section
        id="library-panel-tools"
        className="library-panel library-panel--tools"
        role="tabpanel"
        aria-labelledby="library-tab-tools"
        hidden={activeView !== "tools"}
      >
        <header className="library-panel__header">
          <h2>学习工具</h2>
          <p>{LEARNING_TOOLS.length} 个</p>
        </header>
        <ol className="library-tool-list">
          {LEARNING_TOOLS.map((tool, index) => (
            <li key={tool.url}>
              <span className="library-resource-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <article>
                <div className="library-resource-meta">
                  <span>{LEARNING_TOOL_STATUS_LABELS[tool.status]}</span>
                  <span>{tool.owner}</span>
                </div>
                <h3>{tool.title}</h3>
                <p>{tool.useFor}</p>
              </article>
              <a
                href={tool.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开项目
              </a>
            </li>
          ))}
        </ol>
      </section>

      <section
        id="library-panel-favorites"
        className="library-panel library-panel--favorites"
        role="tabpanel"
        aria-labelledby="library-tab-favorites"
        hidden={activeView !== "favorites"}
      >
        <header className="library-panel__header">
          <h2>我的收藏</h2>
          <p>{visibleFavoriteCount} 项</p>
        </header>

        {favoriteIds.length === 0 ? <EmptyFavorites /> : null}

        {loading ? (
          <div className="library-loading" aria-label="正在加载收藏">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton skeleton--library" key={index} />
            ))}
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 ? (
          <div className="library-results" aria-live="polite">
            <p className="library-panel__count">已收藏 {favoriteItems.length} 项</p>
            <ol className="library-list">
              {favoriteItems.map((item, index) => (
                <FavoriteItem
                  item={item}
                  index={index + 1}
                  onRemove={() => removeFavorite(item.id)}
                  key={item.id}
                />
              ))}
            </ol>
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 && failed ? (
          <LibraryNotice title="部分收藏暂未载入" action="重新加载" onAction={retry} />
        ) : null}

        {!loading &&
        favoriteItems.length > 0 &&
        unavailableFavoriteIds.length > 0 &&
        !failed ? (
          <LibraryNotice
            title={`${unavailableFavoriteIds.length} 项收藏已失效`}
            action="移除失效收藏"
            onAction={clearUnavailable}
          />
        ) : null}

        {!loading &&
        favoriteIds.length > 0 &&
        favoriteItems.length === 0 &&
        failed ? (
          <LibraryNotice title="收藏暂时无法加载" action="重新加载" onAction={retry} />
        ) : null}

        {!loading &&
        favoriteIds.length > 0 &&
        favoriteItems.length === 0 &&
        !failed ? (
          <LibraryNotice
            title="收藏的题目已不可用"
            action="清空失效收藏"
            onAction={clearUnavailable}
          />
        ) : null}
      </section>
    </div>
  );
}

function SourceItem({
  index,
  resource,
}: {
  index: number;
  resource: StudyResource;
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
      <a
        href={resource.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        打开网站
      </a>
    </li>
  );
}

function EmptyFavorites() {
  return (
    <div className="library-empty" role="status">
      <h3>还没有收藏</h3>
      <p>去练习页挑一套题，点“收藏”。</p>
      <a href="/practice">浏览全部练习</a>
    </div>
  );
}

function LibraryNotice({
  title,
  action,
  onAction,
}: {
  title: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="library-notice" role="status">
      <h3>{title}</h3>
      <button type="button" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}

function FavoriteItem({
  item,
  index,
  onRemove,
}: {
  item: PracticeIndexItem;
  index: number;
  onRemove: () => void;
}) {
  const detail = [
    item.skills.map((skill) => skillLabels[skill]).join(" · "),
    item.questionCount === null ? null : `${item.questionCount} 题`,
  ]
    .filter((value): value is string => value !== null)
    .join(" · ");
  const practiceUrl = `/practice?item=${encodeURIComponent(item.id)}`;

  return (
    <li className="library-item" data-kind={item.kind}>
      <span className="library-item__index" aria-hidden="true">
        {String(index).padStart(2, "0")}
      </span>
      <article className="library-item__body">
        <header className="library-item__rubric">
          <div className="evidence-line">
            <span>{item.sourceLabel}</span>
            <span>{detail}</span>
          </div>
        </header>
        <div className="library-item__main">
          <h3>{item.title}</h3>
        </div>
        <footer className="library-item__footer">
          <div className="resource-links">
            <a href={practiceUrl}>进入练习</a>
            <button
              className="text-action"
              type="button"
              aria-label={`取消收藏：${item.title}`}
              onClick={onRemove}
            >
              取消收藏
            </button>
          </div>
        </footer>
      </article>
    </li>
  );
}
