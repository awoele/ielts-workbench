import { useState } from "react";

import { FolioMark } from "../components/FolioMark";

const pageCopy = {
  progress: {
    number: "03",
    label: "PROGRESS",
    eyebrow: "学习台账",
    title: "进度会来自真实作答，而不是空白仪表盘。",
    body: "完成练习与复盘后，这里会按技能分开呈现客观正确率和反馈记录，不把不同证据混成一个虚假总分。",
  },
  vocabulary: {
    number: "04",
    label: "VOCABULARY",
    eyebrow: "主动回忆",
    title: "词汇只从你的错题与主动收藏中生长。",
    body: "练习工作区接入后，词卡会保留来源题目、例句和下次复习时间；当前不会用通用词表伪装成个人数据。",
  },
  settings: {
    number: "05",
    label: "SETTINGS",
    eyebrow: "隐私与同步",
    title: "你的数据边界会先于更多功能。",
    body: "后续这里会管理学习偏好、AI 处理说明与导出。访问口令、会话令牌和模型密钥始终不会进入浏览器可读存储或 GitHub。",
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
      <header className="page-header">
        <FolioMark number={copy.number} label={copy.label} evidence="FOUNDATION" />
        <div className="page-header__copy">
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1>{copy.title}</h1>
          <p>{copy.body}</p>
        </div>
      </header>
      <section className="page-section foundation-note">
        <p className="status-signal">结构已就绪 · 暂无伪造数据</p>
        <p>等真实练习记录接入后，此页才会开始显示你的内容。</p>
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
      </section>
    </div>
  );
}
