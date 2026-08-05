import { useMemo, useState, type FormEvent } from "react";

import type {
  EditorialArticleSummary,
  EditorialGenerationJob,
  EditorialSearchResult,
} from "../../shared/editorial";
import { editorialArticlePath } from "../app/router";
import type { EditorialClient } from "../editorial/api";
import {
  isEditorialJobActive,
  useEditorialLibrary,
  type EditorialJobStorage,
} from "../editorial/state";
import { MediaFrame } from "../components/MediaFrame";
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
import { createVocabularyWorkspaceStore } from "../vocabulary/workspace";
import { LibrarySectionNav } from "./library/LibrarySectionNav";

const DEFAULT_BASELINE_BAND = 4;
const EDITORIAL_SEARCH_PHOTO_OFFSET = 4;
const EDITORIAL_LIBRARY_PHOTO_OFFSET = 20;

function currentBaselineBand(): number {
  try {
    return createVocabularyWorkspaceStore().load().baseline.study_base_band;
  } catch {
    return DEFAULT_BASELINE_BAND;
  }
}

function jobStatus(job: EditorialGenerationJob): string {
  switch (job.state) {
    case "queued":
      return "排队中";
    case "running":
      return "正在生成";
    case "succeeded":
      return "生成完成";
    case "failed":
      return "生成失败";
  }
}

export interface EditorialLibraryPageProps {
  readonly baselineBand?: number;
  readonly client?: EditorialClient;
  readonly storage?: EditorialJobStorage | null;
  readonly pollIntervalMs?: number;
}

export function EditorialLibraryPage({
  baselineBand,
  client,
  storage,
  pollIntervalMs,
}: EditorialLibraryPageProps) {
  const [query, setQuery] = useState("");
  const effectiveBaselineBand = useMemo(
    () => baselineBand ?? currentBaselineBand(),
    [baselineBand],
  );
  const library = useEditorialLibrary({ client, storage, pollIntervalMs });
  const readyArticles = useMemo(
    () => library.articles.filter((article) => article.status === "ready"),
    [library.articles],
  );
  const visibleJobs = useMemo(
    () =>
      library.jobs.filter(
        (job) => isEditorialJobActive(job) || job.state === "failed",
      ),
    [library.jobs],
  );

  const submitSearch = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (query.trim().length < 2) return;
    void library.search(query);
  };

  return (
    <div className="page page--library page--editorial-library editorial-index library-index">
      <EditorialSectionHeader
        eyebrow="Editorial library"
        title="外刊"
        headingLevel={1}
        description="搜索感兴趣的英文文章，生成后直接进入精读。"
      />
      <p className="editorial-library-count" aria-label={`${readyArticles.length} 篇精读`}>
        <strong>{readyArticles.length}</strong>
        <span>篇精读</span>
      </p>
      <LibrarySectionNav current="editorial" />

      <form
        className="editorial-search"
        role="search"
        aria-label="搜索英文文章"
        data-editorial-order="search"
        onSubmit={submitSearch}
      >
        <label htmlFor="editorial-search-query" className="visually-hidden">
          搜索英文文章
        </label>
        <input
          id="editorial-search-query"
          type="search"
          name="query"
          minLength={2}
          maxLength={120}
          value={query}
          aria-label="搜索英文文章"
          placeholder="搜索感兴趣的英文文章"
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <button
          type="submit"
          className="button button--primary"
          disabled={query.trim().length < 2 || library.searchStatus === "loading"}
        >
          {library.searchStatus === "loading" ? "正在搜索" : "搜索"}
        </button>
      </form>

      {visibleJobs.length > 0 || library.jobsMessage !== null ? (
        <GenerationList
          jobs={visibleJobs}
          message={library.jobsMessage}
        />
      ) : null}

      <div className="editorial-library-content" data-editorial-order="content">
        {library.showingSearchResults ? (
          <SearchResults
            results={library.searchResults}
            status={library.searchStatus}
            message={library.searchMessage}
            articles={readyArticles}
            jobs={library.jobs}
            selectedResultId={library.selectedResultId}
            generationStatus={library.generationStatus}
            generationMessage={library.generationMessage}
            onReturn={library.returnToLibrary}
            onSelect={library.selectResult}
            onGenerate={() => void library.generateSelected(effectiveBaselineBand)}
          />
        ) : (
          <RecentIssues
            articles={readyArticles}
            status={library.articlesStatus}
            message={library.articlesMessage}
            onRetry={() => void library.retryArticles()}
          />
        )}
      </div>
    </div>
  );
}

function GenerationList({
  jobs,
  message,
}: {
  jobs: readonly EditorialGenerationJob[];
  message: string | null;
}) {
  return (
    <section
      className="editorial-jobs"
      aria-label="生成进度"
      data-editorial-order="jobs"
    >
      <h2>生成进度</h2>
      {jobs.length > 0 ? (
        <ul>
          {jobs.map((job) => (
            <li key={job.id}>
              <span>{job.source_title}</span>
              {job.state === "succeeded" && job.article_slug !== null ? (
                <a href={editorialArticlePath(job.article_slug)}>打开外刊</a>
              ) : (
                <strong data-state={job.state}>{jobStatus(job)}</strong>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {message !== null ? <p role="status">{message}</p> : null}
    </section>
  );
}

function SearchResults({
  results,
  status,
  message,
  articles,
  jobs,
  selectedResultId,
  generationStatus,
  generationMessage,
  onReturn,
  onSelect,
  onGenerate,
}: {
  results: readonly EditorialSearchResult[];
  status: "error" | "idle" | "loading" | "ready";
  message: string | null;
  articles: readonly EditorialArticleSummary[];
  jobs: readonly EditorialGenerationJob[];
  selectedResultId: string | null;
  generationStatus: "error" | "idle" | "starting";
  generationMessage: string | null;
  onReturn: () => void;
  onSelect: (resultId: string) => void;
  onGenerate: () => void;
}) {
  const articlesByUrl = new Map(
    articles.map((article) => [article.source_url, article] as const),
  );
  const jobsByUrl = new Map(
    jobs
      .filter(
        (job, index) =>
          jobs.findIndex((candidate) => candidate.source_url === job.source_url) ===
          index,
      )
      .map((job) => [job.source_url, job] as const),
  );

  return (
    <section className="editorial-search-results" aria-labelledby="editorial-results-title">
      <header>
        <h2 id="editorial-results-title">搜索结果</h2>
        <button type="button" className="text-action" onClick={onReturn}>
          返回我的外刊
        </button>
      </header>

      {status === "loading" ? (
        <p className="editorial-state" role="status" aria-busy="true">
          正在搜索
        </p>
      ) : null}
      {status === "error" && message !== null ? (
        <p className="editorial-state" role="alert">
          {message}
        </p>
      ) : null}
      {status === "ready" && results.length === 0 ? (
        <p className="editorial-state" role="status">
          没有找到可用文章
        </p>
      ) : null}
      {status === "ready" && results.length > 0 ? (
        <ol className="editorial-result-list">
          {results.map((result, index) => (
            <SearchResultRow
              key={result.id}
              result={result}
              photo={photoForCardIndex(index, EDITORIAL_SEARCH_PHOTO_OFFSET)}
              article={articlesByUrl.get(result.url)}
              job={jobsByUrl.get(result.url)}
              selected={selectedResultId === result.id}
              generationStatus={generationStatus}
              generationMessage={generationMessage}
              onSelect={() => onSelect(result.id)}
              onGenerate={onGenerate}
            />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function SearchResultRow({
  result,
  photo,
  article,
  job,
  selected,
  generationStatus,
  generationMessage,
  onSelect,
  onGenerate,
}: {
  result: EditorialSearchResult;
  photo: StudyPhoto;
  article: EditorialArticleSummary | undefined;
  job: EditorialGenerationJob | undefined;
  selected: boolean;
  generationStatus: "error" | "idle" | "starting";
  generationMessage: string | null;
  onSelect: () => void;
  onGenerate: () => void;
}) {
  const completedSlug = article?.slug ?? job?.article_slug ?? null;
  const hasActiveJob = job !== undefined && isEditorialJobActive(job);
  return (
    <li
      className="editorial-result-row"
      aria-label={result.title}
      data-selected={selected ? "true" : "false"}
    >
      <MediaFrame
        {...photo}
        aspect="hero"
        className="editorial-result-media"
        label="Editorial visual"
      />
      <article className="editorial-result-copy">
        <p className="editorial-source">{result.source}</p>
        <h3>{result.title}</h3>
        <p className="editorial-snippet">{result.snippet}</p>
      </article>
      <div className="editorial-result-actions">
        <a
          href={result.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          阅读原文
        </a>
        {completedSlug !== null ? (
          <a href={editorialArticlePath(completedSlug)}>打开外刊</a>
        ) : hasActiveJob ? (
          <strong data-state={job.state}>{jobStatus(job)}</strong>
        ) : (
          <label className="editorial-result-selector">
            <input
              type="radio"
              name="editorial-source"
              checked={selected}
              disabled={generationStatus === "starting"}
              aria-label={`选择 ${result.title}`}
              onChange={onSelect}
            />
            <span>{selected ? "已选择" : "选择"}</span>
          </label>
        )}
        {selected && completedSlug === null && !hasActiveJob ? (
          <button
            type="button"
            className="button button--primary"
            disabled={generationStatus === "starting"}
            onClick={onGenerate}
          >
            {generationStatus === "starting" ? "正在开始" : "生成外刊"}
          </button>
        ) : null}
      </div>
      {selected && generationStatus === "error" && generationMessage !== null ? (
        <p className="editorial-row-error" role="alert">
          {generationMessage}
        </p>
      ) : null}
    </li>
  );
}

function RecentIssues({
  articles,
  status,
  message,
  onRetry,
}: {
  articles: readonly EditorialArticleSummary[];
  status: "error" | "loading" | "ready";
  message: string | null;
  onRetry: () => void;
}) {
  if (status === "loading") {
    return (
      <p className="editorial-state" role="status" aria-busy="true">
        正在读取我的外刊
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className="editorial-state" role="alert">
        <p>{message ?? "我的外刊暂时无法读取，请稍后重试。"}</p>
        <button type="button" className="text-action" onClick={onRetry}>
          重试
        </button>
      </div>
    );
  }

  return (
    <section className="editorial-recent" aria-label="我的外刊">
      <header>
        <h2>我的外刊</h2>
      </header>
      {articles.length === 0 ? (
        <EditorialEmptyState
          title="还没有外刊"
          description="在上方搜索一篇感兴趣的英文文章。"
        />
      ) : (
        <ol className="editorial-issue-list editorial-feed-grid">
          {articles.map((article, index) => {
            const photo = photoForCardIndex(
              index,
              EDITORIAL_LIBRARY_PHOTO_OFFSET,
            );
            const story: EditorialStory = {
              id: article.slug,
              category: article.source_name,
              title: article.title_en,
              summary: article.title_zh,
              meta: article.generated_at
                ? [new Intl.DateTimeFormat("zh-CN", {
                    month: "short",
                    day: "numeric",
                  }).format(new Date(article.generated_at))]
                : undefined,
              photo,
              href: editorialArticlePath(article.slug),
              actionLabel: "开始精读",
            };
            return (
              <li key={article.slug}>
                <EditorialStoryCard story={story} headingLevel={3} />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
