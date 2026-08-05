import { useCallback, useMemo } from "react";

import { practicePath } from "../app/router";
import { skillLabels } from "../catalog/format";
import {
  EditorialEmptyState,
  EditorialSectionHeader,
  EditorialStoryCard,
  type EditorialStory,
} from "../components/editorial";
import {
  photoForCardIndex,
  type StudyPhoto,
} from "../media/study-photos";
import { usePracticeFavorites } from "../practice/favorites";
import type { PracticeIndexItem } from "../practice/question-index";
import { usePracticeInventory } from "../practice/usePracticeInventory";
import { LibrarySectionNav } from "./library/LibrarySectionNav";

const SAVED_PHOTO_OFFSET = 28;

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

  const loading = favoriteIds.length > 0 && inventory.status === "loading";
  const failed = inventory.status === "partial" || inventory.status === "error";
  const visibleFavoriteCount = loading ? favoriteIds.length : favoriteItems.length;

  const clearUnavailable = useCallback(() => {
    for (const id of unavailableFavoriteIds) removeFavorite(id);
  }, [removeFavorite, unavailableFavoriteIds]);

  return (
    <div className="page page--library editorial-index library-index library-index--saved">
      <EditorialSectionHeader
        eyebrow="Saved stories"
        title="收藏"
        headingLevel={1}
        description="这里只保留你准备继续练习的内容。"
        actionLabel="浏览题库"
        actionHref="/library/practice"
      />
      <p className="library-index__count" aria-label={`${visibleFavoriteCount} 项已保存`}>
        <strong>{visibleFavoriteCount}</strong>
        <span>项已保存</span>
      </p>
      <LibrarySectionNav current="saved" />

      <section className="library-index__content" aria-label="收藏内容">
        {favoriteIds.length === 0 ? (
          <EditorialEmptyState
            title="还没有保存"
            description="在题库中收藏想稍后完成的练习。"
            actionLabel="浏览全部练习"
            actionHref="/library/practice"
          />
        ) : null}

        {loading ? (
          <div className="library-loading" aria-label="正在加载已保存内容">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="skeleton skeleton--library" key={index} />
            ))}
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 ? (
          <div className="library-results" aria-live="polite">
            <p className="visually-hidden">已保存 {favoriteItems.length} 项</p>
            <ol className="library-list editorial-feed-grid">
              {favoriteItems.map((item, index) => (
                <SavedItem
                  item={item}
                  photo={photoForCardIndex(index, SAVED_PHOTO_OFFSET)}
                  onRemove={() => removeFavorite(item.id)}
                  key={item.id}
                />
              ))}
            </ol>
          </div>
        ) : null}

        {!loading && favoriteItems.length > 0 && failed ? (
          <LibraryNotice
            title="部分收藏暂未载入"
            action="重新加载"
            onAction={inventory.retry}
          />
        ) : null}

        {!loading &&
        favoriteItems.length > 0 &&
        unavailableFavoriteIds.length > 0 &&
        !failed ? (
          <LibraryNotice
            title={`${unavailableFavoriteIds.length} 项收藏已失效`}
            action="移除失效内容"
            onAction={clearUnavailable}
          />
        ) : null}

        {!loading && favoriteIds.length > 0 && favoriteItems.length === 0 ? (
          <LibraryNotice
            title={failed ? "收藏暂时无法加载" : "收藏内容已不可用"}
            action={failed ? "重新加载" : "清空失效内容"}
            onAction={failed ? inventory.retry : clearUnavailable}
          />
        ) : null}
      </section>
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
      <button className="text-action" type="button" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}

function SavedItem({
  item,
  photo,
  onRemove,
}: {
  item: PracticeIndexItem;
  photo: StudyPhoto;
  onRemove: () => void;
}) {
  const story: EditorialStory = {
    id: item.id,
    category: item.sourceLabel,
    title: item.title,
    meta: [
      item.skills.map((skill) => skillLabels[skill]).join(" / "),
      item.questionCount === null ? item.taskType : `${item.questionCount} 题`,
    ],
    photo,
    href: practicePath(item.id),
    actionLabel: "开始学习",
  };

  return (
    <li className="library-item" data-kind={item.kind}>
      <EditorialStoryCard
        story={story}
        headingLevel={2}
        actions={
          <button
            className="text-action editorial-card-action"
            type="button"
            aria-label={`取消保存：${item.title}`}
            onClick={onRemove}
          >
            取消保存
          </button>
        }
      />
    </li>
  );
}
