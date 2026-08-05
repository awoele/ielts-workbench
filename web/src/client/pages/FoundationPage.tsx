import { useState } from "react";

import {
  TECHNICAL_SOURCES,
  TECHNICAL_SOURCE_STATUS_LABELS,
} from "../settings/technical-sources";

const pageCopy = {
  settings: {
    title: "设置",
    summary: "分数与逐题正误同步到私有云；答题原文和个人资料留在本机。",
  },
} as const;

export type FoundationPageKind = keyof typeof pageCopy;

export function FoundationPage({
  kind,
  onLogout,
  sessionError,
}: {
  kind: FoundationPageKind;
  onLogout?: () => Promise<void>;
  sessionError?: string | null;
}) {
  const copy = pageCopy[kind];
  const [logoutPending, setLogoutPending] = useState(false);

  async function handleLogout() {
    if (!onLogout || logoutPending) {
      return;
    }

    setLogoutPending(true);
    try {
      await onLogout();
    } finally {
      setLogoutPending(false);
    }
  }

  return (
    <div className="page page--foundation">
      <header className="settings-header">
        <div>
          <p className="eyebrow">WORKBENCH SETTINGS</p>
          <h1>{copy.title}</h1>
        </div>
        <p>{copy.summary}</p>
      </header>

      <dl className="settings-list">
        <div>
          <dt>数据边界</dt>
          <dd>仅同步分数与逐题正误；答案原文、收藏和词汇留在当前浏览器。</dd>
        </div>
        <div>
          <dt>AI 服务</dt>
          <dd>批改与词汇摘录只使用 Gemini；材料临时处理，密钥仅保存在服务端。</dd>
        </div>
        <div>
          <dt>账户</dt>
          <dd>
            {onLogout ? (
              <button
                className="settings-logout"
                type="button"
                onClick={() => void handleLogout()}
                disabled={logoutPending}
              >
                {logoutPending
                  ? "正在退出…"
                  : sessionError
                    ? "重新尝试安全退出"
                    : "安全退出"}
              </button>
            ) : (
              "当前会话"
            )}
          </dd>
        </div>
      </dl>

      <section
        className="settings-technical-sources surface-card"
        aria-labelledby="technical-sources-title"
      >
        <header>
          <h2 id="technical-sources-title">技术与来源</h2>
          <p>以下项目用于功能接入、流程设计或私有资料结构参考。</p>
        </header>
        <ol className="technical-source-list">
          {TECHNICAL_SOURCES.map((source, index) => (
            <li key={source.url} data-status={source.status}>
              <span className="technical-source-list__index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <article>
                <div className="technical-source-list__meta">
                  <span>{TECHNICAL_SOURCE_STATUS_LABELS[source.status]}</span>
                  <span>{source.owner}</span>
                </div>
                <h3>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {source.title}
                  </a>
                </h3>
                <p>{source.useFor}</p>
              </article>
            </li>
          ))}
        </ol>
      </section>

      {sessionError ? (
        <p className="progress-clear-error" role="alert">
          {sessionError}
        </p>
      ) : null}
    </div>
  );
}
