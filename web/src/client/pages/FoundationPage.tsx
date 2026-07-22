import { useState } from "react";

import { FolioMark } from "../components/FolioMark";

const pageCopy = {
  progress: {
    number: "03",
    label: "PROGRESS",
    eyebrow: "本机学习台账",
    title: "进度只来自当前设备上的真实作答。",
    body: "完成练习与复盘后，这里会按技能呈现客观正确率和反馈记录；换一台电脑会使用另一份独立记录。",
    modules: ["作答记录", "技能证据", "复盘记录"],
  },
  vocabulary: {
    number: "04",
    label: "VOCABULARY",
    eyebrow: "主动回忆",
    title: "词汇从当前设备的错题与主动收藏中生长。",
    body: "练习工作区会保留来源题目、例句和下次复习时间；不会用通用词表伪装成个人数据。",
    modules: ["错题来源", "例句语境", "复习日期"],
  },
  settings: {
    number: "05",
    label: "SETTINGS",
    eyebrow: "隐私与同步",
    title: "数据边界会先于更多功能。",
    body: "这里管理本机学习记录、AI 处理说明与导出。访问口令、会话令牌和模型密钥始终不会进入浏览器可读存储或 GitHub。",
    modules: ["学习偏好", "AI 处理说明", "数据导出"],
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
      <header className="page-header page-header--foundation">
        <FolioMark number={copy.number} label={copy.label} evidence="FOUNDATION" />
        <div className="page-header__copy">
          <p className="eyebrow issue-kicker">{copy.eyebrow}</p>
          <h1>{copy.title}</h1>
          <p>{copy.body}</p>
        </div>
      </header>
      <section className="page-section foundation-note foundation-sheet">
        <header className="foundation-sheet__header" aria-hidden="true">
          <span>WORKING SECTION</span>
          <span>{copy.number} / 05</span>
        </header>
        <div className="foundation-sheet__body">
          <div className="foundation-sheet__status">
            <p className="status-signal">结构已就绪 · 暂无伪造数据</p>
            <p>真实作答产生后，此页才会显示当前设备上的内容。</p>
          </div>

          <ol className="foundation-index" aria-label="计划接入的内容">
            {copy.modules.map((module, index) => (
              <li key={module}>
                <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <strong>{module}</strong>
                <small>待真实记录接入</small>
              </li>
            ))}
          </ol>

          {kind === "settings" && sessionError ? (
            <div className="login-error" role="alert">
              <p className="status-signal">退出未完成</p>
              <p>{sessionError}</p>
            </div>
          ) : null}
          {kind === "settings" && onLogout ? (
            <div className="page-actions">
              <button
                className="button button--quiet"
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
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
