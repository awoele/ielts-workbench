import { useEffect, useMemo, useRef, useState } from "react";

import type { EditorialArticleResponse } from "../editorial/api";
import { editorialApi, type EditorialClient } from "../editorial/api";
import { navigate } from "../app/router";
import { ApiError } from "../api/client";
import { EditorialReader } from "../components/EditorialReader";
import {
  saveEditorialExpression,
  savedEditorialExpressionIds,
  type EditorialExpression,
} from "../review/repository";
import {
  createVocabularyWorkspaceStore,
  type VocabularyWorkspaceStore,
} from "../vocabulary/workspace";

type ReaderStatus = "error" | "loading" | "ready";

function readerError(error: unknown): string {
  if (
    error instanceof ApiError &&
    error.code === "editorial_article_not_found"
  ) {
    return "这篇外刊不存在或已被删除。";
  }
  if (
    error instanceof ApiError &&
    (error.code === "network_error" || error.code === "request_timeout")
  ) {
    return "网络连接不稳定，请稍后重试。";
  }
  return "这篇外刊暂时无法打开，请稍后重试。";
}

export interface EditorialReaderPageProps {
  readonly slug: string;
  readonly client?: EditorialClient;
  readonly vocabularyStore?: VocabularyWorkspaceStore;
  onDeleted?(): void;
}

export function EditorialReaderPage({
  slug,
  client = editorialApi,
  vocabularyStore,
  onDeleted,
}: EditorialReaderPageProps) {
  const store = useMemo(
    () => vocabularyStore ?? createVocabularyWorkspaceStore(),
    [vocabularyStore],
  );
  const mountedRef = useRef(true);
  const deleteControllerRef = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<ReaderStatus>("loading");
  const [record, setRecord] = useState<EditorialArticleResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    setStatus("loading");
    setMessage(null);
    setRecord(null);
    void client
      .getArticle(slug, { signal: controller.signal })
      .then((next) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        setRecord(next);
        setStatus("ready");
        try {
          setSavedIds(
            savedEditorialExpressionIds(
              store.load(),
              next.document.expression_bank,
            ),
          );
        } catch {
          setSaveMessage("复习记录暂时无法读取。");
        }
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || controller.signal.aborted) return;
        setStatus("error");
        setMessage(readerError(error));
      });

    return () => {
      mountedRef.current = false;
      controller.abort();
      deleteControllerRef.current?.abort();
    };
  }, [client, slug, store]);

  const saveExpression = (expression: EditorialExpression): void => {
    if (record === null) return;
    try {
      const result = saveEditorialExpression(store, {
        document: record.document,
        expression,
      });
      setSavedIds(
        savedEditorialExpressionIds(
          store.load(),
          record.document.expression_bank,
        ),
      );
      setSaveMessage(
        result.status === "saved" ? "已保存到复习" : "复习中已有这一项",
      );
    } catch {
      setSaveMessage("暂时无法保存到复习，请稍后重试。");
    }
  };

  const confirmDelete = async (): Promise<void> => {
    deleteControllerRef.current?.abort();
    const controller = new AbortController();
    deleteControllerRef.current = controller;
    setDeleting(true);
    setDeleteMessage(null);
    try {
      await client.deleteArticle(slug, { signal: controller.signal });
      if (!mountedRef.current || controller.signal.aborted) return;
      if (onDeleted !== undefined) {
        onDeleted();
      } else {
        navigate("/library/editorial", { replace: true });
      }
    } catch {
      if (!mountedRef.current || controller.signal.aborted) return;
      setDeleting(false);
      setDeleteMessage("删除未能完成，请稍后重试。");
    }
  };

  if (status === "loading") {
    return (
      <div className="page page--editorial-reader editorial-reader-state">
        <a href="/library/editorial">← 返回外刊</a>
        <p role="status" aria-busy="true">
          正在打开外刊
        </p>
      </div>
    );
  }

  if (status === "error" || record === null) {
    return (
      <div className="page page--editorial-reader editorial-reader-state">
        <a href="/library/editorial">返回我的外刊</a>
        <p role="alert">{message ?? "这篇外刊暂时无法打开，请稍后重试。"}</p>
      </div>
    );
  }

  return (
    <div className="page page--editorial-reader">
      <EditorialReader
        document={record.document}
        assets={record.assets}
        savedExpressionIds={savedIds}
        saveMessage={saveMessage}
        deleteConfirmationOpen={deleteConfirmationOpen}
        deleting={deleting}
        deleteMessage={deleteMessage}
        onSaveExpression={saveExpression}
        onRequestDelete={() => {
          setDeleteMessage(null);
          setDeleteConfirmationOpen(true);
        }}
        onCancelDelete={() => {
          setDeleteMessage(null);
          setDeleteConfirmationOpen(false);
        }}
        onConfirmDelete={() => void confirmDelete()}
      />
    </div>
  );
}
