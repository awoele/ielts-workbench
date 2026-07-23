import {
  type ChangeEvent,
  type MouseEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { CatalogItem } from "../../shared/catalog";
import type { PracticeSetSummary } from "../../shared/practice";
import { formatDuration, skillLabels } from "../catalog/format";
import { LIVE_PRACTICE_ITEMS } from "../practice/live-practice-items";
import { usePracticeFavorites } from "../practice/favorites";
import {
  buildPracticeIndex,
  filterPracticeIndex,
  getPracticeIndexTotals,
  paginatePracticeIndex,
  type OfficialPracticeIndexItem,
  type PracticeIndexItem,
  type PracticeIndexKindFilter,
  type PracticeIndexSkillFilter,
  type WebsitePracticeIndexItem,
} from "../practice/question-index";

const PAGE_SIZE = 24;
const OFFICIAL_DRAFTS_KEY = "ielts-workbench.official-drafts.v1";

const kindLabels: Record<Exclude<PracticeIndexKindFilter, "all">, string> = {
  direct: "站内作答",
  official: "IELTS 官方",
  website: "原站练习",
};

const skillOptions: Array<{
  value: PracticeIndexSkillFilter;
  label: string;
}> = [
  { value: "all", label: "全部科目" },
  ...(["listening", "reading", "writing", "speaking"] as const).map(
    (skill) => ({
      value: skill,
      label: skillLabels[skill],
    }),
  ),
];

const kindOptions: Array<{
  value: PracticeIndexKindFilter;
  label: string;
}> = [
  { value: "all", label: "全部来源" },
  { value: "direct", label: "站内作答" },
  { value: "official", label: "IELTS 官方" },
  { value: "website", label: "原站练习" },
];

interface PracticeQuestionBrowserProps {
  readonly directSets: readonly PracticeSetSummary[];
  readonly catalogItems: readonly CatalogItem[];
  readonly catalogStatus: "loading" | "ready" | "error";
  readonly initialItemId?: string | null;
  readonly onOpenDirect: (setId: string) => void;
  readonly onSelectionChange?: (itemId: string | null) => void;
  readonly onViewerStateChange?: (isOpen: boolean) => void;
}

export function PracticeQuestionBrowser({
  directSets,
  catalogItems,
  catalogStatus,
  initialItemId = null,
  onOpenDirect,
  onSelectionChange,
  onViewerStateChange,
}: PracticeQuestionBrowserProps) {
  const [query, setQuery] = useState("");
  const [skill, setSkill] = useState<PracticeIndexSkillFilter>("all");
  const [kind, setKind] = useState<PracticeIndexKindFilter>("all");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(initialItemId);
  const viewerRef = useRef<HTMLDivElement>(null);
  const returnFocusItemIdRef = useRef<string | null>(null);
  const favorites = usePracticeFavorites();

  const index = useMemo(
    () => buildPracticeIndex(directSets, catalogItems, LIVE_PRACTICE_ITEMS),
    [catalogItems, directSets],
  );
  const totals = useMemo(() => getPracticeIndexTotals(index), [index]);
  const filtered = useMemo(
    () => filterPracticeIndex(index, { query, skill, kind }),
    [index, kind, query, skill],
  );
  const paginated = useMemo(
    () => paginatePracticeIndex(filtered, page, PAGE_SIZE),
    [filtered, page],
  );
  const selectedCandidate =
    index.find((item) => item.id === selectedId) ?? null;
  const selected =
    selectedCandidate?.kind === "direct" ? null : selectedCandidate;
  const selectedItemId = selected?.id ?? null;

  useEffect(() => {
    if (initialItemId !== null) {
      setSelectedId(initialItemId);
    }
  }, [initialItemId]);

  useLayoutEffect(() => {
    onViewerStateChange?.(selected !== null);
  }, [onViewerStateChange, selected]);

  useEffect(() => {
    if (selectedItemId !== null || returnFocusItemIdRef.current === null) {
      return;
    }

    const itemId = returnFocusItemIdRef.current;
    returnFocusItemIdRef.current = null;
    window.requestAnimationFrame(() => {
      const originalItemButton = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          "[data-practice-item-id]",
        ),
      ).find((button) => button.dataset.practiceItemId === itemId);
      const fallbackSearch = document.querySelector<HTMLInputElement>(
        ".practice-question-browser__toolbar input[type='search']",
      );
      (originalItemButton ?? fallbackSearch)?.focus();
    });
  }, [selectedItemId]);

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

  const openItem = (
    event: MouseEvent<HTMLButtonElement>,
    item: PracticeIndexItem,
  ) => {
    if (item.kind === "direct") {
      onOpenDirect(item.set.set_id);
      return;
    }

    setSelectedId(item.id);
    onSelectionChange?.(item.id);
    event.currentTarget.blur();
    window.requestAnimationFrame(() => {
      if (typeof viewerRef.current?.scrollIntoView === "function") {
        const reduceMotion =
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
          false;
        viewerRef.current.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
      viewerRef.current
        ?.querySelector<HTMLElement>("[data-viewer-heading]")
        ?.focus();
    });
  };

  if (selected !== null) {
    return (
      <section
        className="practice-question-browser practice-question-browser--viewer"
        aria-labelledby="practice-source-viewer-title"
      >
        <PracticeSourceViewer
          selected={selected}
          viewerRef={viewerRef}
          onClose={() => {
            returnFocusItemIdRef.current = selected.id;
            setSelectedId(null);
            onSelectionChange?.(null);
          }}
        />
      </section>
    );
  }

  return (
    <section
      className="practice-question-browser"
      aria-labelledby="practice-question-browser-title"
    >
      <header className="practice-question-browser__header">
        <div>
          <p className="eyebrow">Practice</p>
          <h1 id="practice-question-browser-title">练习题库</h1>
        </div>
        <dl className="practice-question-browser__totals" aria-label="题库统计">
          <div>
            <dt>练习</dt>
            <dd>{totals.items}</dd>
          </div>
          <div>
            <dt>题目</dt>
            <dd>{totals.countedQuestions}</dd>
          </div>
          <div>
            <dt>官方</dt>
            <dd>{totals.official}</dd>
          </div>
          <div>
            <dt>原站</dt>
            <dd>{totals.website}</dd>
          </div>
        </dl>
      </header>

      <div className="practice-question-browser__toolbar">
        <label className="field">
          <span>搜索题目</span>
          <input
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

      {catalogStatus === "error" ? (
        <p className="practice-question-browser__catalog-state" role="status">
          官方题暂时未载入，其他练习仍可使用。
        </p>
      ) : null}

      <div className="practice-question-browser__workspace">
        <div className="practice-question-browser__results">
          <div className="practice-question-browser__result-heading">
            <p aria-live="polite">
              找到 <strong>{paginated.totalItems}</strong> 项，当前显示{" "}
              <strong>{paginated.items.length}</strong> 项
            </p>
            <span>
              {paginated.page} / {paginated.pageCount}
            </span>
          </div>

          {paginated.items.length === 0 ? (
            <div className="practice-question-browser__empty" role="status">
              <strong>没有匹配题目</strong>
              <p>清空搜索或更换科目、来源。</p>
            </div>
          ) : (
            <ol className="practice-question-browser__list">
              {paginated.items.map((item, index) => (
                <li key={item.id} data-kind={item.kind}>
                  <span className="practice-question-browser__number" aria-hidden="true">
                    {String(
                      (paginated.page - 1) * PAGE_SIZE + index + 1,
                    ).padStart(3, "0")}
                  </span>
                  <article className="practice-question-browser__card">
                    <button
                      className="practice-question-browser__open"
                      type="button"
                      data-practice-item-id={item.id}
                      aria-label={`打开练习：${item.title}`}
                      aria-pressed={selectedId === item.id}
                      onClick={(event) => openItem(event, item)}
                    >
                      <span className="practice-question-browser__rubric">
                        <strong>{kindLabels[item.kind]}</strong>
                        <span>{item.sourceLabel}</span>
                      </span>
                      <span className="practice-question-browser__title">
                        {item.title}
                      </span>
                      <span className="practice-question-browser__meta">
                        {item.skills.map((itemSkill) => skillLabels[itemSkill]).join(" / ")}
                        {" · "}
                        {item.questionCount === null
                          ? formatTaskType(item.taskType)
                          : `${item.questionCount} 题`}
                      </span>
                    </button>
                    <button
                      className="practice-question-browser__favorite"
                      type="button"
                      aria-label={`${favorites.isFavorite(item.id) ? "取消收藏" : "收藏"}：${item.title}`}
                      aria-pressed={favorites.isFavorite(item.id)}
                      onClick={() => favorites.toggleFavorite(item.id)}
                    >
                      {favorites.isFavorite(item.id) ? "已收藏" : "收藏"}
                    </button>
                  </article>
                </li>
              ))}
            </ol>
          )}

          <nav className="practice-question-browser__pagination" aria-label="题目分页">
            <button
              type="button"
              disabled={paginated.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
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
        </div>
      </div>
    </section>
  );
}

function PracticeSourceViewer({
  selected,
  viewerRef,
  onClose,
}: {
  selected: OfficialPracticeIndexItem | WebsitePracticeIndexItem;
  viewerRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  return (
    <div className="practice-source-viewer" ref={viewerRef}>
      <header className="practice-source-viewer__header">
        <div>
          <p>{selected.sourceLabel}</p>
          <h1
            id="practice-source-viewer-title"
            tabIndex={-1}
            data-viewer-heading
          >
            {selected.title}
          </h1>
        </div>
        <button type="button" onClick={onClose}>
          返回题库
        </button>
      </header>

      {selected.kind === "official" ? (
        <OfficialPracticeViewer key={selected.item.exercise_id} item={selected} />
      ) : (
        <WebsitePracticeViewer item={selected} />
      )}
    </div>
  );
}

function OfficialPracticeViewer({
  item,
}: {
  item: OfficialPracticeIndexItem;
}) {
  const [responses, setResponses] = useState<Record<string, string>>(() =>
    loadOfficialResponses(item.item.exercise_id),
  );
  const [saveState, setSaveState] = useState<
    "idle" | "saved" | "error"
  >("idle");
  const document = item.item.resources.find(
    (resource) =>
      resource.role === "question_document" ||
      resource.media_type === "application/pdf",
  );
  const audio = item.item.resources.find((resource) =>
    resource.media_type.startsWith("audio/"),
  );

  if (document === undefined) {
    return (
      <div className="practice-source-viewer__unavailable" role="status">
        <p>这项官方任务暂时没有可打开的题目文件。</p>
      </div>
    );
  }

  const page = document.page_start ?? 1;
  const documentUrl = `${document.url}#page=${page}`;

  return (
    <>
      <div className="practice-source-viewer__meta">
        <span>{skillLabels[item.item.skill]}</span>
        <span>{formatTaskType(item.item.task_type)}</span>
        <span>{item.item.question_count} 题</span>
        <span>{formatDuration(item.item.duration_seconds)}</span>
        <span>
          PDF 第 {page}
          {document.page_end !== undefined && document.page_end !== page
            ? `–${document.page_end}`
            : ""}{" "}
          页
        </span>
      </div>
      {audio === undefined ? null : (
        <audio controls preload="none">
          <source src={audio.url} type={audio.media_type} />
        </audio>
      )}
      <iframe
        src={documentUrl}
        title={`${item.title} IELTS.org 官方题目`}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <form
        className="official-response-pad"
        onSubmit={(event) => {
          event.preventDefault();
          setSaveState(
            saveOfficialResponses(item.item.exercise_id, responses)
              ? "saved"
              : "error",
          );
        }}
      >
        <header>
          <h4>作答</h4>
        </header>
        <div className="official-response-pad__fields">
          {item.item.response_schema.fields.map((field) => (
            <label
              className={
                field.kind === "long_text"
                  ? "official-response-pad__field--long"
                  : undefined
              }
              key={field.field_id}
            >
              <span>{field.label}</span>
              {field.kind === "long_text" ? (
                <textarea
                  rows={8}
                  value={responses[field.field_id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setResponses((current) => ({
                      ...current,
                      [field.field_id]: value,
                    }));
                    setSaveState("idle");
                  }}
                />
              ) : (
                <input
                  type="text"
                  value={responses[field.field_id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setResponses((current) => ({
                      ...current,
                      [field.field_id]: value,
                    }));
                    setSaveState("idle");
                  }}
                />
              )}
            </label>
          ))}
        </div>
        <div className="official-response-pad__actions">
          <button type="submit">保存本次作答</button>
          {saveState === "saved" ? <p role="status">已保存</p> : null}
          {saveState === "error" ? (
            <p className="field-error" role="alert">
              保存失败，请检查浏览器存储设置。
            </p>
          ) : null}
        </div>
      </form>
      <footer className="practice-source-viewer__footer">
        <a href={documentUrl} target="_blank" rel="noopener noreferrer">
          打开官方原件
        </a>
      </footer>
    </>
  );
}

function WebsitePracticeViewer({
  item,
}: {
  item: WebsitePracticeIndexItem;
}) {
  return (
    <>
      <div className="practice-source-viewer__meta">
        <span>{item.skills.map((skill) => skillLabels[skill]).join(" / ")}</span>
        <span>{formatTaskType(item.taskType)}</span>
        <span>{item.selfCheck ? "原站核对" : "原站练习"}</span>
      </div>
      {item.item.embedMode === "iframe" ? (
        <iframe
          key={item.item.url}
          src={item.item.url}
          title={`${item.title} 原站练习`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-forms allow-modals allow-popups allow-same-origin allow-scripts"
        />
      ) : (
        <div className="practice-source-viewer__unavailable" role="status">
          <strong>该网站不允许嵌入其他页面。</strong>
        </div>
      )}
      <footer className="practice-source-viewer__footer">
        <a href={item.item.url} target="_blank" rel="noopener noreferrer">
          打开原站
        </a>
      </footer>
    </>
  );
}

function formatTaskType(taskType: string): string {
  return taskType.replaceAll("_", " ").replaceAll("-", " ");
}

function loadOfficialResponses(exerciseId: string): Record<string, string> {
  try {
    const stored = window.localStorage.getItem(OFFICIAL_DRAFTS_KEY);
    if (stored === null) {
      return {};
    }
    const parsed = JSON.parse(stored) as Record<
      string,
      { responses?: unknown }
    >;
    const responses = parsed[exerciseId]?.responses;
    if (typeof responses !== "object" || responses === null) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(responses).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function saveOfficialResponses(
  exerciseId: string,
  responses: Record<string, string>,
): boolean {
  try {
    const stored = window.localStorage.getItem(OFFICIAL_DRAFTS_KEY);
    const parsed =
      stored === null
        ? {}
        : (JSON.parse(stored) as Record<string, unknown>);
    window.localStorage.setItem(
      OFFICIAL_DRAFTS_KEY,
      JSON.stringify({
        ...parsed,
        [exerciseId]: {
          responses,
          savedAt: new Date().toISOString(),
        },
      }),
    );
    return true;
  } catch {
    return false;
  }
}
