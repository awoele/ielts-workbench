import type { AnswerValue, AttemptRecord, ExerciseDetail, ItemOutcome, PracticeResource } from "../types.js";

export interface ReviewProps {
  attempt: AttemptRecord;
  exercise: ExerciseDetail;
  onBack: () => void;
  onRetry: () => void;
}

function answerText(value: AnswerValue | undefined): string {
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join("、") : "未作答";
  }
  return value?.trim() ? value : "未作答";
}

function outcomeFor(outcomes: ItemOutcome[], fieldId: string): ItemOutcome | undefined {
  return outcomes.find((item) => (item.field_id ?? item.question_id) === fieldId);
}

function normalizedOutcomes(attempt: AttemptRecord): ItemOutcome[] {
  if (attempt.objective_score?.items) {
    return attempt.objective_score.items;
  }
  return Object.entries(attempt.objective_score?.item_results ?? {}).map(([fieldId, correct]) => ({
    field_id: fieldId,
    status: correct ? "correct" : "incorrect",
  }));
}

function outcomeCopy(outcome: ItemOutcome | undefined): { label: string; className: string } {
  if (!outcome || outcome.status === "unscored") {
    return { label: "需教练复盘", className: "review-status--pending" };
  }
  if (outcome.status === "correct") {
    return { label: "正确", className: "review-status--correct" };
  }
  if (outcome.status === "blank") {
    return { label: "未作答", className: "review-status--blank" };
  }
  return { label: "需要订正", className: "review-status--incorrect" };
}

function safeReviewResource(resource: PracticeResource): HTMLAnchorElement | null {
  try {
    const url = new URL(resource.url, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/v1/")) {
      return null;
    }
    const link = document.createElement("a");
    link.href = `${url.pathname}${url.search}${url.hash}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = resource.label ?? "打开本地答案材料";
    return link;
  } catch {
    return null;
  }
}

export function renderReview(container: HTMLElement, props: ReviewProps): void {
  container.replaceChildren();
  const { attempt, exercise } = props;
  const outcomes = normalizedOutcomes(attempt);

  const toolbar = document.createElement("div");
  toolbar.className = "practice-toolbar";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "text-action";
  back.textContent = "← 返回题库";
  back.addEventListener("click", props.onBack);
  const submitted = document.createElement("span");
  submitted.className = "paper-reference";
  const submittedDate = new Date(attempt.submitted_at);
  submitted.textContent = Number.isNaN(submittedDate.valueOf())
    ? "SAVED LOCALLY"
    : `SAVED ${submittedDate.toLocaleString("zh-CN", { hour12: false })}`;
  toolbar.append(back, submitted);

  const paper = document.createElement("article");
  paper.className = "review-paper paper-margin";
  const header = document.createElement("header");
  header.className = "review-heading";
  header.innerHTML = `<div class="section-kicker">REVIEW COPY</div>`;
  const title = document.createElement("h2");
  title.textContent = exercise.title;
  const summary = document.createElement("div");
  summary.className = "review-summary";
  const correct = attempt.objective_score?.correct ?? attempt.objective_score?.correct_items;
  const total = attempt.objective_score?.total ?? attempt.objective_score?.answered_items;
  if (correct !== undefined && total !== undefined) {
    summary.innerHTML = `<strong>${correct} / ${total}</strong><span>确定性判定</span>`;
  } else {
    summary.innerHTML = `<strong>待复盘</strong><span>需 Codex 教练结合题目证据检查</span>`;
  }
  header.append(title, summary);
  paper.append(header);

  const notice = document.createElement("div");
  notice.className = "practice-notice";
  notice.innerHTML = `<strong>练习反馈，不是官方成绩预测。</strong><span>只有具备可靠答案的客观题才会自动判定。</span>`;
  paper.append(notice);

  const answers = document.createElement("section");
  answers.className = "review-answers";
  exercise.response_schema.fields.forEach((field, index) => {
    const outcome = outcomeFor(outcomes, field.field_id);
    const status = outcomeCopy(outcome);
    const row = document.createElement("article");
    row.className = "review-row";
    const number = document.createElement("span");
    number.className = "answer-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const body = document.createElement("div");
    body.className = "review-answer-copy";
    const label = document.createElement("h3");
    label.textContent = field.prompt ?? field.label;
    const response = document.createElement("p");
    response.textContent = answerText(attempt.answers[field.field_id]);
    const marker = document.createElement("span");
    marker.className = `review-status ${status.className}`;
    marker.textContent = status.label;
    body.append(label, response, marker);
    if (outcome?.accepted_answers?.length) {
      const accepted = document.createElement("small");
      accepted.textContent = `可接受答案：${outcome.accepted_answers.join(" / ")}`;
      body.append(accepted);
    }
    row.append(number, body);
    answers.append(row);
  });
  paper.append(answers);

  if (attempt.learner_notes?.trim()) {
    const notes = document.createElement("section");
    notes.className = "review-notes";
    const notesTitle = document.createElement("h3");
    notesTitle.textContent = "你的复盘备注";
    const notesCopy = document.createElement("p");
    notesCopy.textContent = attempt.learner_notes;
    notes.append(notesTitle, notesCopy);
    paper.append(notes);
  }

  if (attempt.review_resources?.length) {
    const resources = document.createElement("section");
    resources.className = "review-resources";
    const heading = document.createElement("h3");
    heading.textContent = "提交后可查看的本地材料";
    resources.append(heading);
    for (const resource of attempt.review_resources) {
      const link = safeReviewResource(resource);
      if (link) {
        resources.append(link);
      }
    }
    if (resources.childElementCount > 1) {
      paper.append(resources);
    }
  }

  const actions = document.createElement("div");
  actions.className = "review-actions";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "primary-action";
  retry.textContent = "再做一次";
  retry.addEventListener("click", props.onRetry);
  const catalog = document.createElement("button");
  catalog.type = "button";
  catalog.className = "secondary-action";
  catalog.textContent = "选择下一份练习";
  catalog.addEventListener("click", props.onBack);
  actions.append(retry, catalog);
  paper.append(actions);
  container.append(toolbar, paper);
}
