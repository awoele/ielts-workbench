import { type FormEvent, useState } from "react";

import { useSession } from "../app/SessionProvider";
import { FolioMark } from "../components/FolioMark";

export function LoginPage() {
  const { error, login, retry, status } = useSession();
  const [accessPhrase, setAccessPhrase] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (accessPhrase.length === 0 || submitting) {
      return;
    }

    setSubmitting(true);
    try {
      await login(accessPhrase);
    } finally {
      setAccessPhrase("");
      setSubmitting(false);
    }
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <main className="login-page" id="main-content">
        <div className="login-page__folio" aria-hidden="true">
          PRIVATE / 01
        </div>
        <section className="login-panel" aria-labelledby="login-title">
          <FolioMark number="IELTS" label="WORKBENCH" evidence="SINGLE LEARNER" />
          <div className="login-panel__copy">
            <p className="eyebrow">私人学习空间</p>
            <h1 id="login-title">回到安静、可追溯的练习现场。</h1>
            <p>
              使用你的访问口令进入。口令只用于换取安全会话，不会保存在浏览器可读存储中。
            </p>
          </div>

          {status === "checking" && error === null ? (
            <div className="async-state" role="status" aria-live="polite">
              <span className="status-signal">正在连接学习空间</span>
            </div>
          ) : (
            <form className="login-form" onSubmit={handleSubmit}>
              <label className="field">
                <span>访问口令</span>
                <input
                  type="password"
                  name="access-phrase"
                  autoComplete="current-password"
                  value={accessPhrase}
                  onChange={(event) => setAccessPhrase(event.currentTarget.value)}
                  disabled={submitting}
                  required
                />
              </label>
              <button
                className="button button--primary"
                type="submit"
                disabled={accessPhrase.length === 0 || submitting}
              >
                {submitting ? "正在验证…" : "进入学习台"}
              </button>
            </form>
          )}

          {error ? (
            <div className="login-error" role="alert">
              <p className="status-signal">未能进入</p>
              <p>{error}</p>
              {status === "checking" ? (
                <button className="button button--quiet" type="button" onClick={() => void retry()}>
                  重新连接
                </button>
              ) : null}
            </div>
          ) : null}

          <p className="privacy-note">
            本站为单人学习工具。学习内容、录音与 AI 请求不会进入公开 GitHub 仓库。
          </p>
        </section>
        <aside className="login-page__note" aria-label="学习原则">
          <span>01</span>
          <p>Evidence before scores.</p>
          <p>先留下证据，再讨论分数。</p>
        </aside>
      </main>
    </>
  );
}
