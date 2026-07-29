import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  EditorialArticleSummary,
  EditorialGenerationJob,
  EditorialSearchResult,
} from "../../shared/editorial";
import { ApiError } from "../api/client";
import {
  editorialApi,
  type EditorialClient,
  type EditorialRequestOptions,
} from "./api";

const EDITORIAL_JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:._-]*$/u;
const MAX_PERSISTED_JOB_IDS = 6;

export const EDITORIAL_ACTIVE_JOB_STORAGE_KEY =
  "ielts-workbench.editorial.active-jobs.v1";

export interface EditorialJobStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type EditorialLoadStatus = "error" | "loading" | "ready";
export type EditorialSearchStatus = "error" | "idle" | "loading" | "ready";
export type EditorialGenerationStatus =
  | "error"
  | "idle"
  | "starting";

export interface EditorialLibraryController {
  readonly articles: readonly EditorialArticleSummary[];
  readonly articlesStatus: EditorialLoadStatus;
  readonly articlesMessage: string | null;
  readonly jobs: readonly EditorialGenerationJob[];
  readonly jobsMessage: string | null;
  readonly searchResults: readonly EditorialSearchResult[];
  readonly searchStatus: EditorialSearchStatus;
  readonly searchMessage: string | null;
  readonly selectedResultId: string | null;
  readonly showingSearchResults: boolean;
  readonly generationStatus: EditorialGenerationStatus;
  readonly generationMessage: string | null;
  search(query: string): Promise<void>;
  selectResult(resultId: string): void;
  generateSelected(baselineBand: number): Promise<void>;
  returnToLibrary(): void;
  retryArticles(): Promise<void>;
}

function browserSessionStorage(): EditorialJobStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isEditorialJobId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 180 &&
    EDITORIAL_JOB_ID_PATTERN.test(value)
  );
}

export function loadActiveEditorialJobIds(
  storage: EditorialJobStorage | null = browserSessionStorage(),
): string[] {
  if (storage === null) return [];
  try {
    const raw = storage.getItem(EDITORIAL_ACTIVE_JOB_STORAGE_KEY);
    if (raw === null) return [];
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return Array.from(new Set(value.filter(isEditorialJobId))).slice(
      0,
      MAX_PERSISTED_JOB_IDS,
    );
  } catch {
    return [];
  }
}

function writeActiveEditorialJobIds(
  storage: EditorialJobStorage | null,
  jobIds: readonly string[],
): void {
  if (storage === null) return;
  const safeIds = Array.from(new Set(jobIds.filter(isEditorialJobId))).slice(
    0,
    MAX_PERSISTED_JOB_IDS,
  );
  try {
    if (safeIds.length === 0) {
      storage.removeItem(EDITORIAL_ACTIVE_JOB_STORAGE_KEY);
    } else {
      storage.setItem(
        EDITORIAL_ACTIVE_JOB_STORAGE_KEY,
        JSON.stringify(safeIds),
      );
    }
  } catch {
    // Recovery is progressive enhancement; the server remains authoritative.
  }
}

export function rememberActiveEditorialJob(
  storage: EditorialJobStorage | null,
  jobId: string,
): void {
  if (!isEditorialJobId(jobId)) return;
  writeActiveEditorialJobIds(storage, [
    jobId,
    ...loadActiveEditorialJobIds(storage),
  ]);
}

export function forgetActiveEditorialJob(
  storage: EditorialJobStorage | null,
  jobId: string,
): void {
  writeActiveEditorialJobIds(
    storage,
    loadActiveEditorialJobIds(storage).filter((candidate) => candidate !== jobId),
  );
}

export function isEditorialJobActive(job: EditorialGenerationJob): boolean {
  return job.state === "queued" || job.state === "running";
}

function mergeEditorialJobs(
  current: readonly EditorialGenerationJob[],
  incoming: readonly EditorialGenerationJob[],
): EditorialGenerationJob[] {
  const byId = new Map(current.map((job) => [job.id, job] as const));
  for (const job of incoming) byId.set(job.id, job);
  return Array.from(byId.values()).sort(
    (left, right) =>
      Date.parse(right.created_at) - Date.parse(left.created_at) ||
      left.id.localeCompare(right.id),
  );
}

function publicErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  switch (error.code) {
    case "editorial_search_result_expired":
      return "搜索结果已过期，请重新搜索。";
    case "editorial_search_rate_limited":
    case "editorial_generation_rate_limited":
    case "editorial_poll_rate_limited":
      return "操作太频繁，请稍后再试。";
    case "request_timeout":
    case "network_error":
      return "网络连接不稳定，请稍后重试。";
    case "request_aborted":
      return fallback;
    default:
      return fallback;
  }
}

function jobIdFromError(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const jobId = error.fields?.job_id;
  return isEditorialJobId(jobId) ? jobId : null;
}

export interface UseEditorialLibraryOptions {
  readonly client?: EditorialClient;
  readonly storage?: EditorialJobStorage | null;
  readonly pollIntervalMs?: number;
}

export function useEditorialLibrary(
  options: UseEditorialLibraryOptions = {},
): EditorialLibraryController {
  const client = options.client ?? editorialApi;
  const storage = useMemo(
    () =>
      options.storage === undefined
        ? browserSessionStorage()
        : options.storage,
    [options.storage],
  );
  const pollIntervalMs = Math.max(3, options.pollIntervalMs ?? 4_000);
  const mountedRef = useRef(true);
  const terminalJobIdsRef = useRef(new Set<string>());
  const searchControllerRef = useRef<AbortController | null>(null);

  const [articles, setArticles] = useState<EditorialArticleSummary[]>([]);
  const [articlesStatus, setArticlesStatus] =
    useState<EditorialLoadStatus>("loading");
  const [articlesMessage, setArticlesMessage] = useState<string | null>(null);
  const [jobs, setJobs] = useState<EditorialGenerationJob[]>([]);
  const [jobsMessage, setJobsMessage] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<EditorialSearchResult[]>([]);
  const [searchStatus, setSearchStatus] =
    useState<EditorialSearchStatus>("idle");
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [showingSearchResults, setShowingSearchResults] = useState(false);
  const [generationStatus, setGenerationStatus] =
    useState<EditorialGenerationStatus>("idle");
  const [generationMessage, setGenerationMessage] = useState<string | null>(
    null,
  );

  const loadArticles = useCallback(
    async (requestOptions: EditorialRequestOptions = {}, silent = false) => {
      if (!silent) setArticlesStatus("loading");
      setArticlesMessage(null);
      try {
        const response = await client.listArticles(requestOptions);
        if (!mountedRef.current) return;
        setArticles(response.articles);
        setArticlesStatus("ready");
      } catch (error) {
        if (!mountedRef.current) return;
        if (!silent) setArticlesStatus("error");
        setArticlesMessage(
          publicErrorMessage(error, "我的外刊暂时无法读取，请稍后重试。"),
        );
      }
    },
    [client],
  );

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    void loadArticles({ signal: controller.signal });

    const persistedJobIds = loadActiveEditorialJobIds(storage);
    if (persistedJobIds.length > 0) {
      void Promise.allSettled(
        persistedJobIds.map(async (jobId) => {
          try {
            const response = await client.getGeneration(jobId, {
              signal: controller.signal,
            });
            if (!mountedRef.current) return;
            setJobs((current) => mergeEditorialJobs(current, [response.job]));
            if (!isEditorialJobActive(response.job)) {
              forgetActiveEditorialJob(storage, jobId);
              const firstTerminalRead = !terminalJobIdsRef.current.has(jobId);
              terminalJobIdsRef.current.add(jobId);
              if (response.job.state === "succeeded" && firstTerminalRead) {
                void loadArticles({ signal: controller.signal }, true);
              }
            }
          } catch (error) {
            if (!mountedRef.current) return;
            if (error instanceof ApiError && error.status === 404) {
              forgetActiveEditorialJob(storage, jobId);
              return;
            }
            setJobsMessage(
              publicErrorMessage(
                error,
                "生成进度暂时无法更新，将自动重试。",
              ),
            );
          }
        }),
      );
    }

    return () => {
      mountedRef.current = false;
      controller.abort();
      searchControllerRef.current?.abort();
    };
  }, [client, loadArticles, storage]);

  const activeJobIds = useMemo(
    () => jobs.filter(isEditorialJobActive).map((job) => job.id).sort(),
    [jobs],
  );
  const activeJobKey = activeJobIds.join("|");

  useEffect(() => {
    const polledJobIds =
      activeJobKey.length === 0 ? [] : activeJobKey.split("|");
    if (polledJobIds.length === 0) return;
    const controller = new AbortController();
    let polling = false;
    let pollCursor = 0;

    const poll = async (): Promise<void> => {
      if (polling) return;
      polling = true;
      try {
        const jobId = polledJobIds[pollCursor % polledJobIds.length];
        pollCursor += 1;
        if (jobId === undefined) return;
        const response = await client.getGeneration(jobId, {
          signal: controller.signal,
        });
        if (!mountedRef.current || controller.signal.aborted) return;
        setJobs((current) => mergeEditorialJobs(current, [response.job]));
        setJobsMessage(null);
        if (!isEditorialJobActive(response.job)) {
          forgetActiveEditorialJob(storage, jobId);
          const firstTerminalRead = !terminalJobIdsRef.current.has(jobId);
          terminalJobIdsRef.current.add(jobId);
          if (response.job.state === "succeeded" && firstTerminalRead) {
            await loadArticles({ signal: controller.signal }, true);
          }
        }
      } catch (error) {
        if (!mountedRef.current || controller.signal.aborted) return;
        const jobId = polledJobIds[(pollCursor - 1) % polledJobIds.length];
        if (
          error instanceof ApiError &&
          error.status === 404 &&
          jobId !== undefined
        ) {
          forgetActiveEditorialJob(storage, jobId);
          setJobs((current) => current.filter((job) => job.id !== jobId));
        } else {
          setJobsMessage(
            publicErrorMessage(
              error,
              "生成进度暂时无法更新，将自动重试。",
            ),
          );
        }
      } finally {
        polling = false;
      }
    };

    const timer = window.setInterval(() => void poll(), pollIntervalMs);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [activeJobKey, client, loadArticles, pollIntervalMs, storage]);

  const search = useCallback(
    async (queryInput: string) => {
      const query = queryInput.trim();
      searchControllerRef.current?.abort();
      const controller = new AbortController();
      searchControllerRef.current = controller;
      setShowingSearchResults(true);
      setSelectedResultId(null);
      setSearchResults([]);
      setSearchStatus("loading");
      setSearchMessage(null);
      setGenerationStatus("idle");
      setGenerationMessage(null);
      try {
        const response = await client.search(
          { query, page_size: 10 },
          { signal: controller.signal },
        );
        if (!mountedRef.current || controller.signal.aborted) return;
        setSearchResults(response.results);
        setSearchStatus("ready");
      } catch (error) {
        if (!mountedRef.current || controller.signal.aborted) return;
        setSearchStatus("error");
        setSearchMessage(
          publicErrorMessage(error, "搜索暂时不可用，请稍后重试。"),
        );
      }
    },
    [client],
  );

  const selectResult = useCallback((resultId: string) => {
    setSelectedResultId(resultId);
    setGenerationStatus("idle");
    setGenerationMessage(null);
  }, []);

  const generateSelected = useCallback(
    async (baselineBand: number) => {
      const selected = searchResults.find(
        (candidate) => candidate.id === selectedResultId,
      );
      if (selected === undefined) return;
      const controller = new AbortController();
      setGenerationStatus("starting");
      setGenerationMessage(null);
      try {
        const response = await client.createGeneration(
          {
            result_id: selected.id,
            baseline_band: baselineBand,
            learning_focus: null,
          },
          { signal: controller.signal },
        );
        rememberActiveEditorialJob(storage, response.job.id);
        if (!mountedRef.current || controller.signal.aborted) return;
        setJobs((current) => mergeEditorialJobs(current, [response.job]));
        if (!isEditorialJobActive(response.job)) {
          terminalJobIdsRef.current.add(response.job.id);
          forgetActiveEditorialJob(storage, response.job.id);
          if (response.job.state === "succeeded") {
            void loadArticles({ signal: controller.signal }, true);
          }
        }
        setGenerationStatus("idle");
      } catch (error) {
        const durableJobId = jobIdFromError(error);
        if (durableJobId !== null) {
          rememberActiveEditorialJob(storage, durableJobId);
        }
        if (!mountedRef.current || controller.signal.aborted) return;
        if (durableJobId !== null) {
          try {
            const recovered = await client.getGeneration(durableJobId, {
              signal: controller.signal,
            });
            if (!mountedRef.current || controller.signal.aborted) return;
            setJobs((current) => mergeEditorialJobs(current, [recovered.job]));
            if (!isEditorialJobActive(recovered.job)) {
              forgetActiveEditorialJob(storage, recovered.job.id);
              terminalJobIdsRef.current.add(recovered.job.id);
              if (recovered.job.state === "succeeded") {
                void loadArticles({ signal: controller.signal }, true);
              }
            }
            setGenerationStatus("idle");
            return;
          } catch {
            // The persisted id will resume against server state on return.
          }
        }
        setGenerationStatus("error");
        setGenerationMessage(
          publicErrorMessage(error, "外刊生成未能开始，请稍后重试。"),
        );
      }
    },
    [client, searchResults, selectedResultId, storage],
  );

  const returnToLibrary = useCallback(() => {
    searchControllerRef.current?.abort();
    setShowingSearchResults(false);
    setSearchStatus("idle");
    setSearchResults([]);
    setSearchMessage(null);
    setSelectedResultId(null);
    setGenerationStatus("idle");
    setGenerationMessage(null);
  }, []);

  const retryArticles = useCallback(
    async () => loadArticles(),
    [loadArticles],
  );

  return {
    articles,
    articlesStatus,
    articlesMessage,
    jobs,
    jobsMessage,
    searchResults,
    searchStatus,
    searchMessage,
    selectedResultId,
    showingSearchResults,
    generationStatus,
    generationMessage,
    search,
    selectResult,
    generateSelected,
    returnToLibrary,
    retryArticles,
  };
}
