import { availablePacks, availableParts, filterExercises } from "../filters.js";
import { SKILLS, type ExerciseSummary, type FilterState, type Skill } from "../types.js";

const SKILL_LABELS: Record<Skill, { zh: string; en: string }> = {
  listening: { zh: "听力", en: "Listening" },
  reading: { zh: "阅读", en: "Reading" },
  writing: { zh: "写作", en: "Writing" },
  speaking: { zh: "口语", en: "Speaking" },
};

export interface CatalogProps {
  exercises: ExerciseSummary[];
  filters: FilterState;
  attemptCount: number | null;
  onFiltersChange: (filters: FilterState) => void;
  onOpenExercise: (exerciseId: string) => void;
}

function availabilityOf(exercise: ExerciseSummary): { available: boolean; label: string; reason: string } {
  if (exercise.available === false) {
    return { available: false, label: "暂不可用", reason: "本地材料尚未就绪" };
  }
  const raw = exercise.availability;
  const status = typeof raw === "string" ? raw : raw?.status ?? "available";
  const reason = typeof raw === "object" && raw?.reason ? raw.reason : "";
  return {
    available: status === "available",
    label: status === "available" ? "可练习" : status === "partial" ? "材料不完整" : "暂不可用",
    reason,
  };
}

function sourceLabel(exercise: ExerciseSummary): string {
  if (exercise.private_only || exercise.source?.private_only) {
    return "私有官方材料";
  }
  if ((exercise.copyright_status ?? exercise.source?.copyright_status) === "synthetic") {
    return "原创演示题";
  }
  return exercise.source?.publisher ?? "本地题库";
}

function makeSelect(label: string, value: string, options: Array<{ value: string; label: string }>): HTMLLabelElement {
  const wrapper = document.createElement("label");
  wrapper.className = "filter-select";
  const caption = document.createElement("span");
  caption.textContent = label;
  const select = document.createElement("select");
  select.dataset.filter = label === "Part" ? "part" : "pack";
  for (const optionValue of options) {
    const option = document.createElement("option");
    option.value = optionValue.value;
    option.textContent = optionValue.label;
    option.selected = optionValue.value === value;
    select.append(option);
  }
  wrapper.append(caption, select);
  return wrapper;
}

export function renderCatalog(container: HTMLElement, props: CatalogProps): void {
  container.replaceChildren();

  const intro = document.createElement("section");
  intro.className = "catalog-intro paper-margin";
  intro.innerHTML = `
    <div class="section-kicker">LOCAL PRACTICE INDEX</div>
    <h2>选一份练习，留下可复盘的证据。</h2>
    <p>题目、音频和作答记录只在本地流转。默认按 Academic 编排。</p>
  `;
  const attemptStamp = document.createElement("div");
  attemptStamp.className = "attempt-stamp";
  attemptStamp.setAttribute("aria-label", props.attemptCount === null ? "本地记录读取中" : `已保存 ${props.attemptCount} 次作答`);
  attemptStamp.innerHTML = `<span>LOCAL RECORD</span><strong>${props.attemptCount ?? "—"}</strong><small>次作答</small>`;
  intro.append(attemptStamp);

  const filterPanel = document.createElement("section");
  filterPanel.className = "catalog-filters";
  filterPanel.setAttribute("aria-label", "题库筛选");

  const variantGroup = document.createElement("div");
  variantGroup.className = "variant-switch";
  variantGroup.setAttribute("role", "group");
  variantGroup.setAttribute("aria-label", "考试类型");
  for (const [value, label] of [["academic", "Academic"], ["general_training", "General Training"]] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "index-tab";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(props.filters.examVariant === value));
    button.addEventListener("click", () => {
      props.onFiltersChange({ ...props.filters, examVariant: value, part: "" });
    });
    variantGroup.append(button);
  }

  const skillGroup = document.createElement("div");
  skillGroup.className = "skill-tabs";
  skillGroup.setAttribute("role", "group");
  skillGroup.setAttribute("aria-label", "四科筛选");
  const skillOptions: Array<{ value: Skill | "all"; label: string; en: string }> = [
    { value: "all", label: "全部", en: "All" },
    ...SKILLS.map((skill) => ({ value: skill, label: SKILL_LABELS[skill].zh, en: SKILL_LABELS[skill].en })),
  ];
  for (const option of skillOptions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "skill-tab";
    button.dataset.skill = option.value;
    button.setAttribute("aria-pressed", String(props.filters.skill === option.value));
    button.innerHTML = `<strong>${option.label}</strong><span>${option.en}</span>`;
    button.addEventListener("click", () => {
      props.onFiltersChange({ ...props.filters, skill: option.value, part: "" });
    });
    skillGroup.append(button);
  }

  const selects = document.createElement("div");
  selects.className = "select-filters";
  const partSelect = makeSelect("Part", props.filters.part, [
    { value: "", label: "全部 Part" },
    ...availableParts(props.exercises, props.filters).map((part) => ({ value: part, label: `Part ${part}` })),
  ]);
  const packSelect = makeSelect("题库", props.filters.packId, [
    { value: "", label: "全部本地题库" },
    ...availablePacks(props.exercises).map(({ id, label }) => ({ value: id, label })),
  ]);
  const partControl = partSelect.querySelector("select");
  const packControl = packSelect.querySelector("select");
  partControl?.addEventListener("change", () => {
    props.onFiltersChange({ ...props.filters, part: partControl.value });
  });
  packControl?.addEventListener("change", () => {
    props.onFiltersChange({ ...props.filters, packId: packControl.value });
  });
  selects.append(partSelect, packSelect);
  filterPanel.append(variantGroup, skillGroup, selects);

  const results = filterExercises(props.exercises, props.filters);
  const listSection = document.createElement("section");
  listSection.className = "exercise-index";
  const listHeader = document.createElement("div");
  listHeader.className = "index-heading";
  listHeader.innerHTML = `<h3>练习索引</h3><span>${results.length} 份可见</span>`;
  listSection.append(listHeader);

  if (results.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-sheet paper-margin";
    empty.innerHTML = `<strong>当前筛选下没有练习。</strong><span>切换科目或题库后再试。</span>`;
    listSection.append(empty);
  } else {
    const list = document.createElement("div");
    list.className = "exercise-list";
    results.forEach((exercise, index) => {
      const availability = availabilityOf(exercise);
      const skill = SKILL_LABELS[exercise.skill];
      const row = document.createElement("article");
      row.className = "exercise-row";
      row.dataset.skill = exercise.skill;
      const number = document.createElement("div");
      number.className = "exercise-number";
      number.textContent = String(index + 1).padStart(2, "0");
      const body = document.createElement("div");
      body.className = "exercise-copy";
      const meta = document.createElement("div");
      meta.className = "exercise-meta";
      meta.innerHTML = `<span>${skill.en} · Part ${exercise.part}</span><span>${sourceLabel(exercise)}</span>`;
      const title = document.createElement("h4");
      title.textContent = exercise.title;
      const detail = document.createElement("p");
      detail.textContent = `${exercise.task_type.replaceAll("_", " ")} · ${Math.ceil(exercise.duration_seconds / 60)} 分钟 · ${exercise.question_count} 题`;
      const status = document.createElement("span");
      status.className = `availability availability--${availability.available ? "ready" : "blocked"}`;
      status.textContent = availability.label;
      if (availability.reason) {
        status.title = availability.reason;
      }
      body.append(meta, title, detail, status);
      const open = document.createElement("button");
      open.type = "button";
      open.className = "open-exercise";
      open.disabled = !availability.available;
      open.textContent = availability.available ? "进入答题纸" : "材料未就绪";
      open.setAttribute("aria-label", `${open.textContent}：${exercise.title}`);
      open.addEventListener("click", () => props.onOpenExercise(exercise.exercise_id));
      row.append(number, body, open);
      list.append(row);
    });
    listSection.append(list);
  }

  container.append(intro, filterPanel, listSection);
}
