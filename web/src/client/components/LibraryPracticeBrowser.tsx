import {
  type ChangeEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { practicePath } from "../app/router";
import { skillLabels } from "../catalog/format";
import {
  photoForCardIndex,
  type StudyPhoto,
} from "../media/study-photos";
import { usePracticeFavorites } from "../practice/favorites";
import {
  filterPracticeIndex,
  paginatePracticeIndex,
  type PracticeIndexItem,
  type PracticeIndexKindFilter,
  type PracticeIndexSkillFilter,
} from "../practice/question-index";
import type { PracticeInventoryStatus } from "../practice/usePracticeInventory";
import { createQueueStore } from "../study-loop/queue-store";
import { MediaFrame } from "./MediaFrame";

const PAGE_SIZE = 24;
const LIBRARY_PHOTO_OFFSET = 10;

const kindLabels: Record<Exclude<PracticeIndexKindFilter, "all">, string> = {
  direct: "站内作答",
  official: "IELTS 官方",
  website: "原站练习",
};

const skillOptions: ReadonlyArray<{
  readonly value: PracticeIndexSkillFilter;
  readonly label: string;
}> = [
  { value: "all", label: "全部科目" },
  ...(["listening", "reading", "writing", "speaking"] as const).map(
    (skill) => ({ value: skill, label: skillLabels[skill] }),
  ),
];

const kindOptions: ReadonlyArray<{
  readonly value: PracticeIndexKindFilter;
  readonly label: string;
}> = [
  { value: "all", label: "全部来源" },
  { value: "direct", label: "站内作答" },
  { value: "official", label: "IELTS 官方" },
  { value: "website", label: "原站练习" },
];

export interface LibraryPracticeBrowserProps {
  readonly items: readonly PracticeIndexItem[];
  readonly status: PracticeInventoryStatus;
  readonly initialSkill: PracticeIndexSkillFilter;
  readonly focusSearch?: boolean;
  readonly onRetry: () => void;
}

export function LibraryPracticeBrowser({
  items,
  status,
  initialSkill,
  focusSearch = false,
  onRetry,
}: LibraryPracticeBrowserProps) {
  const [query, setQuery] = useState("");
  const [skill, setSkill] =
    useState<PracticeIndexSkillFilter>(initialSkill);
  const [kind, setKind] = useState<PracticeIndexKindFilter>("all");
  const [page, setPage] = useState(1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const favorites = usePracticeFavorites();
  const queueStore = useMemo(
    () =>
      typeof window === "undefined"
        ? null
        : createQueueStore(window.localStorage),
    [],
  );
  const [queuedIds, setQueuedIds] = useState<ReadonlySet<string>>(() => {
    try {
      return new Set(queueStore?.list().map((item) => item.contentId) ?? []);
    } catch {
      return new Set();
    }
  });

  const toggleQueued = (contentId: string): void => {
    if (queueStore === null) return;
    try {
      if (queuedIds.has(contentId)) {
        queueStore.remove(contentId);
      } else {
        queueStore.enqueue(contentId);
      }
      setQueuedIds(new Set(queueStore.list().map((item) => item.contentId)));
    } catch {
      // Preserve the last valid local state when storage is unavailable.
    }
  };

  useEffect(() => {
    setSkill(initialSkill);
    setPage(1);
  }, [initialSkill]);

  useEffect(() => {
    if (focusSearch) searchInputRef.current?.focus();
  }, [focusSearch]);

  const filtered = useMemo(
    () => filterPracticeIndex(items, { query, skill, kind }),
    [items, kind, query, skill],
  );
  const paginated = useMemo(
    () => paginatePracticeIndex(filtered, page, PAGE_SIZE),
    [filtered, page],
  );

  const resetPage = () => setPage(1);
  const updateQuery = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.currentTarget.value);
    resetPage();
  };
  const updateSkill = (event: ChangeEvent<HTMLSelectElement>) => {
    setSkill(event.currentTarget.value as PracticeIndexSkillFilter);
    resetPage();
  };
  const updateKind = (event: ChangeEvent<HTMLSelectElement>) => {
    setKind(event.currentTarget.value as PracticeIndexKindFilter);
    resetPage();
  };

  return (
    <section
      className="practice-question-browser library-practice-browser"
      aria-label="练习目录"
    >
      <header className="practice-question-browser__header">
        <p className="practice-question-browser__total">
          {items.length} 项练习
        </p>
      </header>

      <div className="practice-question-browser__toolbar">
        <label className="field" htmlFor="practice-library-search">
          <span>搜索题目</span>
          <input
            id="practice-library-search"
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={updateQuery}
            placeholder="题型、题目或来源"
          />
        </label>
        <label className="field">
          <span>科目</span>
          <select value={skill} onChange={updateSkill}>
            {skillOptions.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>来源</span>
          <select value={kind} onChange={updateKind}>
            {kindOptions.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {status === "loading" ? (
        <p className="practice-question-browser__catalog-state" role="status">
          正在载入完整目录，已到达的内容可以先使用。
        </p>
      ) : null}
      {status === "partial" ? (
        <p className="practice-question-browser__catalog-state" role="status">
          部分来源暂未载入，当前结果仍可使用。
        </p>
      ) : null}

      <p
        className="practice-question-browser__result-status visually-hidden"
        aria-live="polite"
      >
        筛选后共 {paginated.totalItems} 项
      </p>

      {status === "error" && items.length === 0 ? (
        <div className="practice-question-browser__empty" role="status">
          <strong>练习目录暂时无法加载</strong>
          <button type="button" onClick={onRetry}>
            重新加载
          </button>
        </div>
      ) : (
        <div className="practice-question-browser__workspace">
          <div className="practice-question-browser__results">
            {paginated.items.length === 0 ? (
              <div className="practice-question-browser__empty" role="status">
                <strong>没有匹配题目</strong>
                <p>清空搜索或更换科目、来源。</p>
              </div>
            ) : (
              <ol
                className="practice-question-browser__list"
                aria-label="练习列表"
              >
                {paginated.items.map((item, index) => (
                  <PracticeItem
                    item={item}
                    photo={photoForCardIndex(
                      (paginated.page - 1) * PAGE_SIZE + index,
                      LIBRARY_PHOTO_OFFSET,
                    )}
                    saved={favorites.isFavorite(item.id)}
                    queued={queuedIds.has(item.id)}
                    onToggleSaved={() => favorites.toggleFavorite(item.id)}
                    onToggleQueued={() => toggleQueued(item.id)}
                    key={item.id}
                  />
                ))}
              </ol>
            )}

            {paginated.pageCount > 1 ? (
              <nav
                className="practice-question-browser__pagination"
                aria-label="题目分页"
              >
                <button
                  type="button"
                  disabled={paginated.page <= 1}
                  onClick={() =>
                    setPage((current) => Math.max(1, current - 1))
                  }
                >
                  上一页
                </button>
                <span>
                  第 {paginated.page} 页，共 {paginated.pageCount} 页
                </span>
                <button
                  type="button"
                  disabled={paginated.page >= paginated.pageCount}
                  onClick={() =>
                    setPage((current) =>
                      Math.min(paginated.pageCount, current + 1),
                    )
                  }
                >
                  下一页
                </button>
              </nav>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function PracticeItem({
  item,
  photo,
  saved,
  queued,
  onToggleSaved,
  onToggleQueued,
}: {
  item: PracticeIndexItem;
  photo: StudyPhoto;
  saved: boolean;
  queued: boolean;
  onToggleSaved: () => void;
  onToggleQueued: () => void;
}) {
  return (
    <li data-kind={item.kind}>
      <article className="practice-question-browser__card">
        <MediaFrame
          {...photo}
          aspect="thumbnail"
          label={item.skills.join(" / ") + " visual"}
        />
        <div className="practice-question-browser__copy">
          <p className="practice-question-browser__rubric">
            <strong>{kindLabels[item.kind]}</strong>
            <span>{item.sourceLabel}</span>
          </p>
          <h2 className="practice-question-browser__title">{item.title}</h2>
          <p className="practice-question-browser__meta">
            {item.skills.map((itemSkill) => skillLabels[itemSkill]).join(" / ")}
            {" · "}
            {item.questionCount === null
              ? formatTaskType(item.taskType)
              : `${item.questionCount} 题`}
          </p>
          <div className="practice-question-browser__relations">
            <button
              className="practice-question-browser__favorite"
              type="button"
              aria-label={`${saved ? "取消保存" : "保存"}：${item.title}`}
              aria-pressed={saved}
              onClick={onToggleSaved}
            >
              {saved ? "已保存" : "保存"}
            </button>
            <button
              className="practice-question-browser__favorite"
              type="button"
              aria-label={`${queued ? "已加入稍后练" : "稍后练"}：${item.title}`}
              aria-pressed={queued}
              onClick={onToggleQueued}
            >
              {queued ? "已加入稍后练" : "稍后练"}
            </button>
          </div>
          <a
            className="practice-question-browser__open"
            href={practicePath(item.id)}
            aria-label={`开始学习：${item.title}`}
          >
            开始学习 <span aria-hidden="true">→</span>
          </a>
        </div>
      </article>
    </li>
  );
}

function formatTaskType(taskType: string): string {
  return taskType.replaceAll("_", " ").replaceAll("-", " ");
}
