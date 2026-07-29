import { useCallback, useMemo } from "react";

import { practicePath } from "../app/router";
import { skillLabels } from "../catalog/format";
import { usePracticeFavorites } from "../practice/favorites";
import type { PracticeIndexItem } from "../practice/question-index";
import { usePracticeInventory } from "../practice/usePracticeInventory";
import { LibrarySectionNav } from "./library/LibrarySectionNav";

export function LibraryPage() {
  const inventory = usePracticeInventory();
  const { favoriteIds, removeFavorite } = usePracticeFavorites();

  const favoriteItems = useMemo(() => {
    const itemsById = new Map(
      inventory.items.map((item) => [item.id, item] as const),
    );
    return favoriteIds
      .map((id) => itemsById.get(id))
      .filter((item): item is PracticeIndexItem => item !== undefined);
  }, [favoriteIds, inventory.items]);

  const unavailableFavoriteIds = useMemo(() => {
    const availableIds = new Set(inventory.items.map((item) => item.id));
    return favoriteIds.filter((id) => !availableIds.has(id));
  }, [favoriteIds, inventory.items]);

  const loading =
    favoriteIds.length > 0 && inventory.status === "loading";
  const failed =
    inventory.status === "partial" || inventory.status === "error";
  const visibleFavoriteCount = loading
    ? favoriteIds.length
    : favoriteItems.length;

  const clearUnavailable = useCallback(() => {
    for (const id of unavailableFavoriteIds) {
      removeFavorite(id);
    }
  }, [removeFavorite, unavailableFavoriteIds]);

  return (
    <div className="page page--library">
      <header className="saved-page-header library-panel__header">
        <h1 id="saved-library-title">已保存</h1>
        <p>{visibleFavoriteCount} 项</p>
      </header>
      <LibrarySectionNav current="saved" />

      <section
        className="library-panel library-panel--saved"
        aria-labelledby="saved-library-title"
      >
        {favoriteIds.length === 0 ? <EmptySaved /> : null}

        {loading ? (
          <div className="library-loading" aria-label="正在加载已保存内容">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton skeleton--library" key={index} />
            ))}
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 ? (
          <div className="library-results" aria-live="polite">
            <p className="library-panel__count visually-hidden">
              已保存 {favoriteItems.length} 项
            </p>
            <ol className="library-list">
              {favoriteItems.map((item) => (
                <SavedItem
                  item={item}
                  onRemove={() => removeFavorite(item.id)}
                  key={item.id}
                />
              ))}
            </ol>
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 && failed ? (
          <LibraryNotice
            title="部分保存内容暂未载入"
            action="重新加载"
            onAction={inventory.retry}
          />
        ) : null}

        {!loading &&
        favoriteItems.length > 0 &&
        unavailableFavoriteIds.length > 0 &&
        !failed ? (
          <LibraryNotice
            title={`${unavailableFavoriteIds.length} 项保存内容已失效`}
            action="移除失效内容"
            onAction={clearUnavailable}
          />
        ) : null}

        {!loading &&
        favoriteIds.length > 0 &&
        favoriteItems.length === 0 &&
        failed ? (
          <LibraryNotice
            title="已保存内容暂时无法加载"
            action="重新加载"
            onAction={inventory.retry}
          />
        ) : null}

        {!loading &&
        favoriteIds.length > 0 &&
        favoriteItems.length === 0 &&
        !failed ? (
          <LibraryNotice
            title="保存的内容已不可用"
            action="清空失效内容"
            onAction={clearUnavailable}
          />
        ) : null}
      </section>
    </div>
  );
}

function EmptySaved() {
  return (
    <div className="library-empty" role="status">
      <h2>还没有保存</h2>
      <p>在练习目录里保存想稍后使用的内容。</p>
      <div className="resource-links">
        <a href="/library/practice">浏览全部练习</a>
        <a href="/library/editorial">搜索外刊</a>
      </div>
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
      <h2>{title}</h2>
      <button type="button" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}

function SavedItem({
  item,
  onRemove,
}: {
  item: PracticeIndexItem;
  onRemove: () => void;
}) {
  const detail = [
    item.skills.map((skill) => skillLabels[skill]).join(" · "),
    item.questionCount === null ? null : `${item.questionCount} 题`,
  ]
    .filter((value): value is string => value !== null)
    .join(" · ");

  return (
    <li className="library-item" data-kind={item.kind}>
      <article className="library-item__body">
        <header className="library-item__rubric">
          <div className="evidence-line">
            <span>{item.sourceLabel}</span>
            <span>{detail}</span>
          </div>
        </header>
        <div className="library-item__main">
          <h2>{item.title}</h2>
        </div>
        <footer className="library-item__footer">
          <div className="resource-links">
            <a href={practicePath(item.id)}>开始学习</a>
            <button
              className="text-action"
              type="button"
              aria-label={`取消保存：${item.title}`}
              onClick={onRemove}
            >
              取消保存
            </button>
          </div>
        </footer>
      </article>
    </li>
  );
}
