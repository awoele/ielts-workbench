import { getExercise, getProgress, listExercises, submitAttempt } from "./api.js";
import { buildAttemptPayload, createAttemptSession } from "./attempt.js";
import { DEFAULT_FILTERS } from "./filters.js";
import { createTimer, readTimer, startTimer, tickTimer, type TimerState } from "./timer.js";
import type {
  AnswerValue,
  AttemptRecord,
  AttemptSession,
  ExerciseDetail,
  ExerciseSummary,
  FilterState,
} from "./types.js";
import { renderCatalog } from "./ui/catalog.js";
import { renderPractice, type PracticeView } from "./ui/practice.js";
import { renderReview } from "./ui/review.js";

type Screen = "catalog" | "practice" | "review";

const rootElement = document.querySelector<HTMLElement>("#app");
if (!rootElement) {
  throw new Error("Missing #app root");
}
const appRoot: HTMLElement = rootElement;

let screen: Screen = "catalog";
let exercises: ExerciseSummary[] = [];
let filters: FilterState = { ...DEFAULT_FILTERS };
let attemptCount: number | null = null;
let activeExercise: ExerciseDetail | null = null;
let activeAttempt: AttemptRecord | null = null;
let timerState: TimerState | null = null;
let attemptSession: AttemptSession | null = null;
let practiceView: PracticeView | null = null;
let timerInterval: number | null = null;

function stopTimerLoop(): void {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function makeButton(label: string, active: boolean, enabled: boolean, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "document-tab";
  button.textContent = label;
  button.disabled = !enabled;
  button.setAttribute("aria-current", active ? "page" : "false");
  button.addEventListener("click", onClick);
  return button;
}

function createShell(current: Screen): HTMLElement {
  appRoot.replaceChildren();
  const shell = document.createElement("div");
  shell.className = "desk-shell";
  const header = document.createElement("header");
  header.className = "desk-header";
  const brand = document.createElement("div");
  brand.className = "brand-lockup";
  brand.innerHTML = `
    <span class="brand-code">IELTS // LOCAL</span>
    <h1>雅思练习台</h1>
    <p>题库与作答只留在这台电脑</p>
  `;
  const privacy = document.createElement("div");
  privacy.className = "privacy-seal";
  privacy.innerHTML = `<span aria-hidden="true">●</span><strong>PRIVATE</strong><small>127.0.0.1</small>`;
  header.append(brand, privacy);

  const tabs = document.createElement("nav");
  tabs.className = "document-tabs";
  tabs.setAttribute("aria-label", "练习阶段");
  tabs.append(
    makeButton("题库 Catalog", current === "catalog", true, showCatalog),
    makeButton("作答 Practice", current === "practice", activeExercise !== null, () => {
      if (activeExercise) showPractice();
    }),
    makeButton("复盘 Review", current === "review", activeAttempt !== null, () => {
      if (activeAttempt && activeExercise) showReview(activeAttempt, activeExercise);
    }),
  );

  const content = document.createElement("main");
  content.id = "workbench-content";
  content.className = "workbench-content";
  shell.append(header, tabs, content);
  appRoot.append(shell);
  return content;
}

function showLoading(message: string): HTMLElement {
  const content = createShell(screen);
  const panel = document.createElement("div");
  panel.className = "loading-sheet paper-margin";
  panel.innerHTML = `<span class="loading-rule" aria-hidden="true"></span><strong>${message}</strong>`;
  content.append(panel);
  return content;
}

function showFatal(message: string, retry: () => void): void {
  const content = createShell(screen);
  const panel = document.createElement("section");
  panel.className = "error-sheet paper-margin";
  const title = document.createElement("h2");
  title.textContent = "本地服务没有返回可用内容";
  const copy = document.createElement("p");
  copy.textContent = message;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "primary-action";
  button.textContent = "重新读取";
  button.addEventListener("click", retry);
  panel.append(title, copy, button);
  content.append(panel);
}

function showCatalog(): void {
  stopTimerLoop();
  screen = "catalog";
  const content = createShell("catalog");
  renderCatalog(content, {
    exercises,
    filters,
    attemptCount,
    onFiltersChange(nextFilters): void {
      filters = nextFilters;
      showCatalog();
    },
    onOpenExercise(exerciseId): void {
      void openExercise(exerciseId);
    },
  });
}

async function openExercise(exerciseId: string): Promise<void> {
  stopTimerLoop();
  screen = "practice";
  showLoading("正在装入本地题目…");
  try {
    activeExercise = await getExercise(exerciseId);
    activeAttempt = null;
    timerState = createTimer(activeExercise.duration_seconds);
    attemptSession = null;
    showPractice();
  } catch (error) {
    const message = error instanceof Error ? error.message : "读取题目失败。";
    showFatal(message, () => void openExercise(exerciseId));
  }
}

function beginPractice(): void {
  if (!activeExercise || !timerState || timerState.startedAtMs !== null) {
    return;
  }
  const now = Date.now();
  timerState = startTimer(timerState, now);
  attemptSession = createAttemptSession(
    activeExercise.exercise_id,
    new Date(now).toISOString(),
    () => crypto.randomUUID(),
  );
  showPractice();
}

function ensureTimerLoop(): void {
  if (timerInterval !== null || !timerState || timerState.startedAtMs === null) {
    return;
  }
  timerInterval = window.setInterval(() => {
    if (!timerState) {
      return;
    }
    timerState = tickTimer(timerState, Date.now());
    practiceView?.updateTimer(readTimer(timerState, Date.now()));
  }, 1_000);
}

function showPractice(): void {
  if (!activeExercise || !timerState) {
    showCatalog();
    return;
  }
  screen = "practice";
  const content = createShell("practice");
  const started = timerState.startedAtMs !== null;
  practiceView = renderPractice(content, {
    exercise: activeExercise,
    timer: readTimer(timerState, Date.now()),
    started,
    submitting: false,
    onBack: showCatalog,
    onStart: beginPractice,
    onSubmit(answers, learnerNotes): void {
      void saveAttempt(answers, learnerNotes);
    },
  });
  ensureTimerLoop();
}

async function saveAttempt(answers: Record<string, AnswerValue>, learnerNotes: string): Promise<void> {
  if (!activeExercise || !timerState || !attemptSession) {
    return;
  }
  attemptSession = { ...attemptSession, answers, learnerNotes };
  const elapsed = readTimer(timerState, Date.now()).elapsedSeconds;
  const payload = buildAttemptPayload(attemptSession, elapsed);
  practiceView?.setSubmitting(true);
  try {
    const record = await submitAttempt(payload);
    activeAttempt = record;
    attemptCount = (attemptCount ?? 0) + 1;
    stopTimerLoop();
    showReview(record, activeExercise);
  } catch (error) {
    practiceView?.setSubmitting(false);
    practiceView?.showError(error instanceof Error ? error.message : "保存失败，请重试。作答仍保留在当前页面。");
  }
}

function showReview(attempt: AttemptRecord, exercise: ExerciseDetail): void {
  stopTimerLoop();
  screen = "review";
  activeAttempt = attempt;
  const content = createShell("review");
  renderReview(content, {
    attempt,
    exercise,
    onBack: showCatalog,
    onRetry: () => void openExercise(exercise.exercise_id),
  });
}

async function initialise(): Promise<void> {
  screen = "catalog";
  showLoading("正在读取本地练习索引…");
  try {
    const [loadedExercises, progress] = await Promise.all([
      listExercises(),
      getProgress().catch(() => null),
    ]);
    exercises = loadedExercises;
    attemptCount = progress?.attempt_count ?? null;
    showCatalog();
  } catch (error) {
    showFatal(error instanceof Error ? error.message : "题库读取失败。", () => void initialise());
  }
}

void initialise();
