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
        <header className="login-masthead">
          <div className="login-masthead__brand">
            <strong>IELTS</strong>
            <span>workbench</span>
          </div>
          <p>Private academic practice</p>
        </header>

        <div className="login-page__document">
          <div className="login-page__folio" aria-hidden="true">
            PRIVATE EDITION / 01
          </div>
          <section className="login-panel" aria-labelledby="login-title">
            <FolioMark number="IELTS" label="WORKBENCH" evidence="LOCAL RECORDS" />
            <div className="login-panel__copy">
              <p className="eyebrow issue-kicker">私人备考空间</p>
              <h1 id="login-title">进入学习台</h1>
              <p>
                粘贴访问口令，进入题库与练习。
              </p>
            </div>

            {status === "checking" && error === null ? (
              <div className="async-state" role="status" aria-live="polite">
                <span className="status-signal">正在连接备考空间</span>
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
              作答记录保存在当前设备；访问口令不会写入浏览器存储。
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
