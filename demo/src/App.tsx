import {
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";

import mistyLake from "./assets/misty-lake.webp";
import stairLight from "./assets/stair-light.webp";
import windowProfile from "./assets/window-profile.webp";
import {
  demoPassage,
  demoQuestions,
  seededAttempts,
  type DemoAttempt,
  type DemoPath,
} from "./data";
import {
  loadDemoResult,
  resetDemo,
  saveDemoResult,
  scoreDemoAnswers,
  type DemoResult,
} from "./demo-state";

const navItems: readonly { path: DemoPath; label: string; step: string }[] = [
  { path: "/", label: "今日", step: "01" },
  { path: "/practice", label: "练习", step: "02" },
  { path: "/review", label: "复盘", step: "03" },
];

function normalizePath(pathname: string): DemoPath | "/not-found" {
  if (pathname === "/" || pathname === "/practice" || pathname === "/review") {
    return pathname;
  }
  return "/not-found";
}

function navigate(path: DemoPath): void {
  if (window.location.pathname !== path) {
    window.history.pushState(null, "", path);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function DemoLink({
  children,
  className,
  path,
}: {
  children: ReactNode;
  className?: string;
  path: DemoPath;
}) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(path);
  };

  return (
    <a className={className} href={path} onClick={handleClick}>
      {children}
    </a>
  );
}

function formatAccuracy(correct: number, total: number): string {
  if (total === 0) return "—";
  const value = (correct / total) * 100;
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function TourRail({ path }: { path: DemoPath | "/not-found" }) {
  return (
    <aside className="tour-rail" aria-label="面试演示导览">
      <div className="tour-rail__copy">
        <span className="demo-dot" aria-hidden="true" />
        <strong>Portfolio demo</strong>
        <span>脱敏样例 · 无私人数据 · 无外部 AI 调用</span>
      </div>
      <ol className="tour-rail__steps">
        {navItems.map((item) => (
          <li key={item.path} data-current={path === item.path}>
            <DemoLink path={item.path}>
              <span>{item.step}</span>
              {item.label}
            </DemoLink>
          </li>
        ))}
      </ol>
    </aside>
  );
}

function Header({ path }: { path: DemoPath | "/not-found" }) {
  return (
    <header className="masthead">
      <div className="masthead__inner">
        <DemoLink className="brand" path="/">
          <strong>IELTS</strong>
          <span>workbench</span>
          <em>DEMO</em>
        </DemoLink>
        <nav aria-label="主要导航">
          <ul>
            {navItems.map((item) => (
              <li key={item.path}>
                <DemoLink
                  className={path === item.path ? "is-current" : undefined}
                  path={item.path}
                >
                  {item.label}
                </DemoLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}

function Shell({
  children,
  onReset,
  path,
}: {
  children: ReactNode;
  onReset: () => void;
  path: DemoPath | "/not-found";
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <TourRail path={path} />
      <Header path={path} />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="footer">
        <p>
          <strong>IELTS Workbench · Public Demo</strong>
          <span>本页只使用原创练习与合成学习记录。</span>
        </p>
        <button type="button" onClick={onReset}>
          重置演示
        </button>
      </footer>
    </div>
  );
}

function Metric({ label, note, value }: { label: string; note: string; value: string }) {
  return (
    <div className="metric">
      <dt>{label}</dt>
      <dd>{value}</dd>
      <small>{note}</small>
    </div>
  );
}

function TodayPage({ result }: { result: DemoResult | null }) {
  const baseCorrect = seededAttempts.reduce((sum, attempt) => sum + attempt.correct, 0);
  const baseTotal = seededAttempts.reduce((sum, attempt) => sum + attempt.total, 0);
  const correct = baseCorrect + (result?.attempt.correct ?? 0);
  const total = baseTotal + (result?.attempt.total ?? 0);

  return (
    <div className="page page--today">
      <section className="demo-thesis" aria-labelledby="demo-title">
        <div className="demo-thesis__copy">
          <p className="eyebrow">PORTFOLIO DEMO · TWO-MINUTE TOUR</p>
          <h1 id="demo-title">把一次练习，变成下一次进步的证据。</h1>
          <p className="demo-thesis__lead">
            从今日任务开始，完成一组原创阅读，再查看系统如何把逐题结果整理成可执行的复盘建议。
          </p>
          <div className="button-row">
            <DemoLink className="button button--primary" path="/practice">
              开始演示练习 <span aria-hidden="true">↗</span>
            </DemoLink>
            <DemoLink className="button button--quiet" path="/review">
              直接查看复盘
            </DemoLink>
          </div>
          <p className="privacy-note">
            不需要口令。答案只保存在当前浏览器，刷新后仍可继续，也可以随时重置。
          </p>
        </div>
        <figure className="demo-thesis__media">
          <img src={windowProfile} alt="旅途中靠窗阅读的学习场景" />
          <figcaption>Today → Practice → Evidence review</figcaption>
        </figure>
      </section>

      <section className="today-focus" aria-labelledby="today-focus-title">
        <div className="today-focus__main">
          <p className="eyebrow">TODAY'S FOCUS</p>
          <h2 id="today-focus-title">
            {result === null ? "Quiet Libraries, Clear Choices" : "复盘刚完成的阅读练习"}
          </h2>
          <p>
            {result === null
              ? "用 5 道题完成一次短阅读诊断，题目覆盖主旨、事实判断与信息定位。"
              : `本次答对 ${result.attempt.correct} / ${result.attempt.total}，查看证据与下一练建议。`}
          </p>
          <dl className="today-focus__facts">
            <div>
              <dt>预计用时</dt>
              <dd>8 分钟</dd>
            </div>
            <div>
              <dt>练习来源</dt>
              <dd>站内原创</dd>
            </div>
            <div>
              <dt>完成条件</dt>
              <dd>提交 5 题</dd>
            </div>
          </dl>
          <DemoLink
            className="text-link"
            path={result === null ? "/practice" : "/review"}
          >
            {result === null ? "开始今日任务" : "查看本次复盘"} <span aria-hidden="true">→</span>
          </DemoLink>
        </div>
        <img src={mistyLake} alt="薄雾中的湖面与山峦" />
      </section>

      <section className="metrics-band" aria-label="演示学习进度">
        <div className="metrics-band__heading">
          <p className="eyebrow">STUDY SIGNAL</p>
          <h2>进度不只是一条正确率。</h2>
          <p>系统同时保留练习次数、逐题证据和下一次行动。</p>
        </div>
        <dl className="metrics-grid">
          <Metric
            label="练习次数"
            value={String(seededAttempts.length + Number(result !== null))}
            note="可回看记录"
          />
          <Metric label="累计答对" value={`${correct} / ${total}`} note="逐题可追溯" />
          <Metric label="累计正确率" value={formatAccuracy(correct, total)} note="仅作学习参考" />
        </dl>
      </section>

      <section className="subject-grid" aria-labelledby="subjects-title">
        <header className="section-heading">
          <div>
            <p className="eyebrow">PRACTICE LIBRARY</p>
            <h2 id="subjects-title">四科入口，同一条学习路径。</h2>
          </div>
          <p>本演示开放阅读闭环，其余科目展示产品结构。</p>
        </header>
        <div className="subject-grid__items">
          <article className="subject-card subject-card--feature">
            <img src={stairLight} alt="明暗交错的室内楼梯" />
            <div>
              <p>READING · OPEN DEMO</p>
              <h3>从段落证据找到唯一成立的答案</h3>
              <DemoLink className="text-link" path="/practice">
                进入阅读练习 →
              </DemoLink>
            </div>
          </article>
          {[
            ["Listening", "听清信息，再把答案留在纸面上"],
            ["Writing", "把想法写成可修改的英语"],
            ["Speaking", "用完整表达留下复盘证据"],
          ].map(([label, title]) => (
            <article className="subject-card" key={label}>
              <p>{label}</p>
              <h3>{title}</h3>
              <span>产品结构预览</span>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function Timer() {
  const [seconds, setSeconds] = useState(8 * 60);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setSeconds((current) => Math.max(0, current - 1));
    }, 1_000);
    return () => window.clearInterval(interval);
  }, []);

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return (
    <time className="timer" aria-label={`剩余 ${minutes} 分 ${remainder} 秒`}>
      {String(minutes).padStart(2, "0")}:{String(remainder).padStart(2, "0")}
    </time>
  );
}

function PracticePage({
  onResult,
  result,
}: {
  onResult: (result: DemoResult) => void;
  result: DemoResult | null;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(
    result === null ? {} : { ...result.answers },
  );
  const [submission, setSubmission] = useState<DemoResult | null>(result);
  const answeredCount = Object.values(answers).filter((answer) => answer.trim()).length;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const nextResult = scoreDemoAnswers(answers);
    saveDemoResult(nextResult);
    setSubmission(nextResult);
    onResult(nextResult);
    window.requestAnimationFrame(() => {
      document.getElementById("practice-result")?.scrollIntoView({ behavior: "smooth" });
    });
  };

  return (
    <div className="page page--practice">
      <header className="practice-header">
        <div>
          <p className="eyebrow">ORIGINAL READING · DEMO SET</p>
          <h1>{demoPassage.title}</h1>
          <p>阅读文章并完成 5 题。未作答的题目也可以提交，系统会保留证据边界。</p>
        </div>
        <div className="practice-header__status">
          <span>{answeredCount} / {demoQuestions.length} 已作答</span>
          <Timer />
        </div>
      </header>

      <form className="practice-workspace" onSubmit={submit}>
        <article className="passage" aria-labelledby="passage-title">
          <div className="passage__meta">
            <span>{demoPassage.label}</span>
            <span>原创演示材料</span>
          </div>
          <h2 id="passage-title">{demoPassage.title}</h2>
          {demoPassage.sections.map((section) => (
            <section key={section.label}>
              <h3>{section.label}</h3>
              <p>{section.text}</p>
            </section>
          ))}
        </article>

        <section className="answer-sheet" aria-labelledby="answer-sheet-title">
          <header>
            <p className="eyebrow">ANSWER SHEET</p>
            <h2 id="answer-sheet-title">作答</h2>
          </header>
          {demoQuestions.map((question) => {
            const current = answers[question.id] ?? "";
            const isCorrect = submission?.correctQuestionIds.includes(question.id) ?? false;
            return (
              <fieldset className="question" key={question.id}>
                <legend>
                  <span>{String(question.number).padStart(2, "0")}</span>
                  {question.prompt}
                </legend>
                {question.options === undefined ? (
                  <label className="text-answer">
                    <span>填写答案</span>
                    <input
                      autoComplete="off"
                      inputMode="numeric"
                      name={question.id}
                      value={current}
                      onChange={(event) =>
                        setAnswers((previous) => ({
                          ...previous,
                          [question.id]: event.currentTarget.value,
                        }))
                      }
                    />
                  </label>
                ) : (
                  <div className="option-list">
                    {question.options.map((option) => (
                      <label key={option.value}>
                        <input
                          checked={current === option.value}
                          name={question.id}
                          type="radio"
                          value={option.value}
                          onChange={(event) =>
                            setAnswers((previous) => ({
                              ...previous,
                              [question.id]: event.currentTarget.value,
                            }))
                          }
                        />
                        <span>{option.value}</span>
                        {option.label}
                      </label>
                    ))}
                  </div>
                )}
                {submission === null ? null : (
                  <div className="question-feedback" data-correct={isCorrect}>
                    <strong>{isCorrect ? "正确" : `参考答案：${question.answer}`}</strong>
                    <p>{question.explanation}</p>
                    <small>证据：{question.evidence}</small>
                  </div>
                )}
              </fieldset>
            );
          })}
          <div className="submit-panel">
            <div>
              <strong>{answeredCount} / {demoQuestions.length}</strong>
              <span>答案仅保存在当前浏览器</span>
            </div>
            <button className="button button--primary" type="submit">
              {submission === null ? "提交并核对" : "重新核对"}
            </button>
          </div>
        </section>
      </form>

      {submission === null ? null : (
        <section className="result-panel" id="practice-result" aria-live="polite">
          <div className="result-panel__score">
            <p>本次结果</p>
            <strong>{submission.attempt.correct} / {submission.attempt.total}</strong>
            <span>{formatAccuracy(submission.attempt.correct, submission.attempt.total)}</span>
          </div>
          <div className="result-panel__copy">
            <p className="eyebrow">NEXT STEP</p>
            <h2>核对完成，下一步看证据。</h2>
            <p>复盘页会把本次结果与历史样例合并，给出结论、证据、优先改法和下一练。</p>
            <DemoLink className="button button--inverse" path="/review">
              查看证据复盘 →
            </DemoLink>
          </div>
        </section>
      )}
    </div>
  );
}

function ReviewPage({ result }: { result: DemoResult | null }) {
  const attempts: readonly DemoAttempt[] = result === null
    ? seededAttempts
    : [result.attempt, ...seededAttempts];
  const totals = attempts.reduce(
    (summary, attempt) => ({
      correct: summary.correct + attempt.correct,
      total: summary.total + attempt.total,
    }),
    { correct: 0, total: 0 },
  );
  const currentAccuracy = result === null
    ? null
    : Number(((result.attempt.correct / result.attempt.total) * 100).toFixed(1));

  return (
    <div className="page page--review">
      <header className="review-header">
        <div>
          <p className="eyebrow">EVIDENCE REVIEW</p>
          <h1>学习记录</h1>
        </div>
        <p>
          演示数据已就绪 · {result === null ? "完成练习后可查看本次结果" : "本次练习已合并"}
        </p>
      </header>

      <dl className="review-ledger">
        <Metric label="练习次数" value={String(attempts.length)} note="次" />
        <Metric label="累计答对" value={`${totals.correct} / ${totals.total}`} note="题" />
        <Metric label="累计正确率" value={formatAccuracy(totals.correct, totals.total)} note="学习参考" />
        <Metric label="最近练习" value={formatDate(attempts[0].submittedAt)} note="本地时间" />
      </dl>

      <section className="coach" aria-labelledby="coach-title">
        <header>
          <p>STUDY COACH</p>
          <h2 id="coach-title">从结果到下一练</h2>
        </header>
        <div className="coach__grid">
          <article>
            <span>01 · 结论</span>
            <h3>
              {result === null
                ? "已有记录显示信息定位基本稳定。"
                : currentAccuracy !== null && currentAccuracy >= 80
                  ? "本次短阅读完成度较高，可以提高题量。"
                  : "先稳定事实判断，再增加练习长度。"}
            </h3>
          </article>
          <article>
            <span>02 · 证据</span>
            <ul>
              <li>累计 {attempts.length} 次练习，正确率 {formatAccuracy(totals.correct, totals.total)}。</li>
              <li>
                {result === null
                  ? "最近一次样例记录答对 9 / 12。"
                  : `刚完成的演示练习答对 ${result.attempt.correct} / ${result.attempt.total}。`}
              </li>
            </ul>
          </article>
          <article>
            <span>03 · 怎么改</span>
            <ol>
              <li>判断题先圈定陈述中的范围词。</li>
              <li>每个答案都回指一个明确段落证据。</li>
              <li>错题只记录原因，不重复抄题。</li>
            </ol>
          </article>
          <article className="coach__next">
            <span>04 · 下一练</span>
            <h3>12 分钟阅读 · 城市降温材料</h3>
            <p>完成 8 题，并为每道判断题标注证据句。</p>
            <DemoLink className="text-link" path="/practice">
              再做一次演示 →
            </DemoLink>
          </article>
        </div>
      </section>

      <section className="attempt-history" aria-labelledby="history-title">
        <header className="section-heading">
          <div>
            <p className="eyebrow">RECENT ATTEMPTS</p>
            <h2 id="history-title">最近练习</h2>
          </div>
          <p>显示 {attempts.length} / {attempts.length}</p>
        </header>
        <ol>
          {attempts.map((attempt, index) => (
            <li key={attempt.id}>
              <span className="attempt-number">{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h3>{attempt.title}</h3>
                <time dateTime={attempt.submittedAt}>{formatDate(attempt.submittedAt)}</time>
              </div>
              <strong>{attempt.correct} / {attempt.total}</strong>
              <span>{formatAccuracy(attempt.correct, attempt.total)}</span>
            </li>
          ))}
        </ol>
      </section>

      {result === null ? (
        <section className="review-cta">
          <img src={mistyLake} alt="薄雾中的湖面与山峦" />
          <div>
            <p className="eyebrow">MAKE THE LOOP YOURS</p>
            <h2>现在完成一组题，看看复盘如何变化。</h2>
            <DemoLink className="button button--primary" path="/practice">
              开始演示练习 →
            </DemoLink>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function NotFoundPage() {
  return (
    <section className="not-found">
      <p className="eyebrow">404 · DEMO ROUTE</p>
      <h1>这里没有演示内容。</h1>
      <DemoLink className="button button--primary" path="/">
        返回今日任务
      </DemoLink>
    </section>
  );
}

export function App() {
  const [path, setPath] = useState<DemoPath | "/not-found">(() =>
    normalizePath(window.location.pathname),
  );
  const [result, setResult] = useState<DemoResult | null>(() => loadDemoResult());

  useEffect(() => {
    const update = (): void => setPath(normalizePath(window.location.pathname));
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    window.requestAnimationFrame(() => document.getElementById("main-content")?.focus());
  }, [path]);

  const page = useMemo(() => {
    switch (path) {
      case "/":
        return <TodayPage result={result} />;
      case "/practice":
        return <PracticePage onResult={setResult} result={result} />;
      case "/review":
        return <ReviewPage result={result} />;
      case "/not-found":
        return <NotFoundPage />;
    }
  }, [path, result]);

  const handleReset = (): void => {
    resetDemo();
    setResult(null);
    navigate("/");
  };

  return (
    <Shell onReset={handleReset} path={path}>
      {page}
    </Shell>
  );
}
