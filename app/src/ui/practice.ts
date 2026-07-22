import type {
  AnswerValue,
  ExerciseDetail,
  PracticeResource,
  ResponseField,
} from "../types.js";
import { formatClock, type TimerSnapshot } from "../timer.js";

export interface PracticeProps {
  exercise: ExerciseDetail;
  timer: TimerSnapshot;
  started: boolean;
  submitting: boolean;
  onBack: () => void;
  onStart: () => void;
  onSubmit: (answers: Record<string, AnswerValue>, learnerNotes: string) => void;
}

export interface PracticeView {
  updateTimer: (timer: TimerSnapshot) => void;
  setSubmitting: (submitting: boolean) => void;
  showError: (message: string) => void;
}

function localResourceUrl(raw: string): string | null {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/v1/")) {
      return null;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function resourceLabel(resource: PracticeResource): string {
  if (resource.label) {
    return resource.label;
  }
  if (resource.media_type === "application/pdf") {
    return "打开本地题目 PDF";
  }
  if (resource.media_type.startsWith("audio/")) {
    return "本地听力音频";
  }
  return "打开本地材料";
}

function renderResource(resource: PracticeResource): HTMLElement | null {
  const url = localResourceUrl(resource.url);
  if (!url) {
    return null;
  }
  const wrapper = document.createElement("div");
  wrapper.className = "resource-item";
  if (resource.media_type.startsWith("audio/")) {
    const label = document.createElement("span");
    label.textContent = resourceLabel(resource);
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "metadata";
    audio.src = url;
    audio.setAttribute("aria-label", resourceLabel(resource));
    wrapper.append(label, audio);
    return wrapper;
  }
  if (resource.media_type.startsWith("image/")) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = resourceLabel(resource);
    image.loading = "lazy";
    wrapper.append(image);
    return wrapper;
  }
  const link = document.createElement("a");
  link.href = resource.page_start ? `${url}#page=${resource.page_start}` : url;
  link.target = "_blank";
  link.rel = "noopener";
  const pages = resource.page_start
    ? ` · 第 ${resource.page_start}${resource.page_end && resource.page_end !== resource.page_start ? `–${resource.page_end}` : ""} 页`
    : "";
  link.textContent = `${resourceLabel(resource)}${pages}`;
  wrapper.append(link);
  return wrapper;
}

function optionParts(option: ResponseField["options"] extends Array<infer T> | undefined ? T : never): { value: string; label: string } {
  return typeof option === "string" ? { value: option, label: option } : option;
}

function makeAnswerControl(field: ResponseField, started: boolean): HTMLElement {
  if (field.kind === "long_text") {
    const textarea = document.createElement("textarea");
    textarea.id = `answer-${field.field_id}`;
    textarea.name = field.field_id;
    textarea.rows = 12;
    textarea.required = field.required;
    textarea.disabled = !started;
    textarea.placeholder = field.placeholder ?? "在这里输入作答…";
    return textarea;
  }
  if (field.kind === "single_choice" || field.kind === "multi_choice") {
    const group = document.createElement("div");
    group.className = "answer-options";
    group.dataset.fieldId = field.field_id;
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", field.prompt ?? field.label);
    for (const rawOption of field.options ?? []) {
      const option = optionParts(rawOption);
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = field.kind === "single_choice" ? "radio" : "checkbox";
      input.name = field.field_id;
      input.value = option.value;
      input.required = field.required && field.kind === "single_choice";
      input.disabled = !started;
      const text = document.createElement("span");
      text.textContent = option.label;
      label.append(input, text);
      group.append(label);
    }
    return group;
  }
  const input = document.createElement("input");
  input.id = `answer-${field.field_id}`;
  input.type = "text";
  input.name = field.field_id;
  input.required = field.required;
  input.disabled = !started;
  input.autocomplete = "off";
  input.spellcheck = field.kind !== "short_text";
  input.placeholder = field.placeholder ?? "输入答案";
  return input;
}

function collectAnswers(form: HTMLFormElement, fields: ResponseField[]): Record<string, AnswerValue> {
  const answers: Record<string, AnswerValue> = {};
  for (const field of fields) {
    if (field.kind === "multi_choice") {
      answers[field.field_id] = [...form.querySelectorAll<HTMLInputElement>(`input[name="${CSS.escape(field.field_id)}"]:checked`)]
        .map(({ value }) => value);
      continue;
    }
    if (field.kind === "single_choice") {
      answers[field.field_id] = form.querySelector<HTMLInputElement>(`input[name="${CSS.escape(field.field_id)}"]:checked`)?.value ?? "";
      continue;
    }
    answers[field.field_id] = form.elements.namedItem(field.field_id) instanceof HTMLInputElement
      || form.elements.namedItem(field.field_id) instanceof HTMLTextAreaElement
      ? (form.elements.namedItem(field.field_id) as HTMLInputElement | HTMLTextAreaElement).value
      : "";
  }
  return answers;
}

export function renderPractice(container: HTMLElement, props: PracticeProps): PracticeView {
  container.replaceChildren();
  const { exercise } = props;

  const toolbar = document.createElement("div");
  toolbar.className = "practice-toolbar";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "text-action";
  back.textContent = "← 返回题库";
  back.addEventListener("click", props.onBack);
  const reference = document.createElement("span");
  reference.className = "paper-reference";
  reference.textContent = `${exercise.skill.toUpperCase()} / PART ${exercise.part}`;
  toolbar.append(back, reference);

  const layout = document.createElement("div");
  layout.className = "practice-layout";
  const paper = document.createElement("article");
  paper.className = "question-paper paper-margin";

  const heading = document.createElement("header");
  heading.className = "question-heading";
  const eyebrow = document.createElement("div");
  eyebrow.className = "section-kicker";
  eyebrow.textContent = `${exercise.task_type.replaceAll("_", " ")} · ${exercise.question_count} 题`;
  const title = document.createElement("h2");
  title.textContent = exercise.title;
  const instructions = document.createElement("p");
  instructions.className = "instructions";
  instructions.textContent = exercise.instructions ?? "阅读材料并完成下方答题纸。";
  heading.append(eyebrow, title, instructions);
  paper.append(heading);

  if (exercise.resources.length > 0) {
    const resources = document.createElement("section");
    resources.className = "resource-strip";
    const resourceHeading = document.createElement("h3");
    resourceHeading.textContent = "本地材料";
    resources.append(resourceHeading);
    for (const resource of exercise.resources) {
      const rendered = renderResource(resource);
      if (rendered) {
        resources.append(rendered);
      }
    }
    if (resources.childElementCount > 1) {
      paper.append(resources);
    }
  }

  if (exercise.content_blocks.length > 0) {
    const content = document.createElement("section");
    content.className = "question-content";
    for (const block of exercise.content_blocks) {
      const item = document.createElement(block.kind === "heading" ? "h3" : "div");
      item.className = `content-block content-block--${block.kind}`;
      const headingText = block.heading ?? block.title;
      if (headingText) {
        const blockHeading = document.createElement("h3");
        blockHeading.textContent = headingText;
        item.append(blockHeading);
      }
      if (block.text) {
        const text = document.createElement("p");
        text.textContent = block.text;
        item.append(text);
      }
      if (block.items?.length) {
        const list = document.createElement("ol");
        for (const listItem of block.items) {
          const entry = document.createElement("li");
          entry.textContent = listItem;
          list.append(entry);
        }
        item.append(list);
      }
      content.append(item);
    }
    paper.append(content);
  }

  const form = document.createElement("form");
  form.className = "answer-sheet";
  const formHeading = document.createElement("div");
  formHeading.className = "answer-sheet-heading";
  formHeading.innerHTML = `<span>ANSWER SHEET</span><strong>答题纸</strong>`;
  form.append(formHeading);

  exercise.response_schema.fields.forEach((field, index) => {
    const row = document.createElement("div");
    row.className = "answer-row";
    const number = document.createElement("span");
    number.className = "answer-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const body = document.createElement("div");
    body.className = "answer-body";
    const label = document.createElement("label");
    label.htmlFor = `answer-${field.field_id}`;
    label.textContent = field.prompt ?? field.label;
    if (field.required) {
      const required = document.createElement("span");
      required.className = "required-mark";
      required.textContent = "必答";
      label.append(required);
    }
    body.append(label, makeAnswerControl(field, props.started));
    row.append(number, body);
    form.append(row);
  });

  const notesRow = document.createElement("div");
  notesRow.className = "answer-row answer-row--notes";
  notesRow.innerHTML = `<span class="answer-number">N</span>`;
  const notesBody = document.createElement("div");
  notesBody.className = "answer-body";
  const notesLabel = document.createElement("label");
  notesLabel.htmlFor = "learner-notes";
  notesLabel.textContent = "复盘备注（可选）";
  const notes = document.createElement("textarea");
  notes.id = "learner-notes";
  notes.rows = 3;
  notes.disabled = !props.started;
  notes.placeholder = "记下不确定的题、时间压力或想让 Codex 检查的地方。";
  notesBody.append(notesLabel, notes);
  notesRow.append(notesBody);
  form.append(notesRow);

  const formError = document.createElement("p");
  formError.className = "form-error";
  formError.setAttribute("role", "alert");
  formError.tabIndex = -1;
  formError.hidden = true;
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "primary-action save-attempt";
  submit.disabled = !props.started || props.submitting;
  submit.textContent = props.submitting ? "正在保存…" : "保存本次作答";
  form.append(formError, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!props.started || !form.reportValidity()) {
      return;
    }
    props.onSubmit(collectAnswers(form, exercise.response_schema.fields), notes.value);
  });
  paper.append(form);

  const timerPanel = document.createElement("aside");
  timerPanel.className = "timer-panel";
  timerPanel.setAttribute("aria-label", "练习计时器");
  const timerLabel = document.createElement("span");
  timerLabel.textContent = "TIME REMAINING";
  const timerValue = document.createElement("output");
  timerValue.className = "timer-value";
  timerValue.setAttribute("aria-live", "off");
  const timerHint = document.createElement("p");
  timerHint.textContent = props.started ? "计时结束不会自动交卷。" : "开始后才会记录用时。";
  const expiry = document.createElement("p");
  expiry.className = "timer-expired";
  expiry.setAttribute("role", "status");
  expiry.hidden = props.timer.phase !== "expired";
  expiry.textContent = "建议时间已到，你仍可继续作答并手动保存。";
  const start = document.createElement("button");
  start.type = "button";
  start.className = "primary-action start-timer";
  start.disabled = props.started;
  start.textContent = props.started ? "计时进行中" : "开始计时并作答";
  start.addEventListener("click", props.onStart);
  timerPanel.append(timerLabel, timerValue, timerHint, expiry, start);

  layout.append(paper, timerPanel);
  container.append(toolbar, layout);

  const updateTimer = (timer: TimerSnapshot): void => {
    timerValue.value = formatClock(timer.remainingSeconds);
    timerValue.textContent = formatClock(timer.remainingSeconds);
    timerValue.setAttribute("aria-label", `剩余 ${formatClock(timer.remainingSeconds)}`);
    expiry.hidden = timer.phase !== "expired";
  };
  updateTimer(props.timer);

  return {
    updateTimer,
    setSubmitting(submitting: boolean): void {
      submit.disabled = submitting;
      submit.textContent = submitting ? "正在保存…" : "保存本次作答";
    },
    showError(message: string): void {
      formError.textContent = message;
      formError.hidden = false;
      formError.focus();
    },
  };
}
