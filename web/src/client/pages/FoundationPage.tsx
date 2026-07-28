import { useState } from "react";

const pageCopy = {
  settings: {
    title: "设置",
    summary: "学习数据留在当前设备，模型密钥只保存在服务端。",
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
        <h1>{copy.title}</h1>
        <p>{copy.summary}</p>
      </header>

      <dl className="settings-list">
        <div>
          <dt>本机数据</dt>
          <dd>练习、收藏和词汇保存在当前浏览器，不会自动同步到其他设备。</dd>
        </div>
        <div>
          <dt>AI 摘录</dt>
          <dd>材料经服务端临时处理，API 密钥不会进入浏览器或 GitHub。</dd>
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

      {sessionError ? (
        <p className="progress-clear-error" role="alert">
          {sessionError}
        </p>
      ) : null}
    </div>
  );
}
