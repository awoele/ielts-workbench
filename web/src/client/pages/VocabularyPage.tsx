import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ApiError, vocabularyApi } from "../api/client";
import { MediaFrame } from "../components/MediaFrame";
import { STUDY_PHOTOS } from "../media/study-photos";
import {
  createVocabularyWorkspaceStore,
  estimateStudyBase,
  listDueVocabularyCards,
  VOCABULARY_MATERIAL_LIMIT,
  type StudyLevelInput,
  type VocabularyBaseline,
  type VocabularyCard,
  type VocabularyCardInput,
  type VocabularyCardKind,
  type VocabularyMaterialSource,
  type VocabularyReviewOutcome,
  type VocabularyStorage,
  type VocabularyWorkspace,
} from "../vocabulary/workspace";
import { ReviewSectionNav } from "./review/ReviewSectionNav";
import type {
  VocabularyExtractionRequest,
  VocabularyExtractionResponse,
} from "../../shared/vocabulary";

const MAX_FILE_SIZE_BYTES = 256 * 1024;
const MIN_MATERIAL_CHARACTERS = 40;
const MAX_MATERIAL_CHARACTERS = 32_000;

type LevelChoice =
  | "ielts"
  | "gaokao-120"
  | "gaokao-150"
  | "cet4"
  | "cet6"
  | "none";

type VocabularyTab = "review" | "extract" | "manage";

const VOCABULARY_TABS: ReadonlyArray<{
  id: VocabularyTab;
  label: string;
}> = [
  { id: "review", label: "复习" },
  { id: "extract", label: "AI 摘录" },
  { id: "manage", label: "管理" },
];

type VocabularyExtractor = (
  request: VocabularyExtractionRequest,
) => Promise<VocabularyExtractionResponse>;

export interface VocabularyPageProps {
  storage?: VocabularyStorage;
  extractor?: VocabularyExtractor;
}

export interface VocabularyFileContents {
  fileName: string;
  sourceType: "txt" | "md";
  text: string;
}

function normalizeMaterialText(value: string): string {
  const normalized = value.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  if (normalized.includes("\u0000")) {
    throw new Error("文本包含无法处理的空字符，请换一个文件或重新粘贴。");
  }

  const text = normalized.trim();
  if (text.length < MIN_MATERIAL_CHARACTERS) {
    throw new Error(`文本至少需要 ${MIN_MATERIAL_CHARACTERS} 个字符。`);
  }
  if (text.length > MAX_MATERIAL_CHARACTERS) {
    throw new Error(`文本最多保留 ${MAX_MATERIAL_CHARACTERS} 个字符。`);
  }
  return text;
}

export async function readVocabularyFile(
  file: File,
): Promise<VocabularyFileContents> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("文件不能超过 256 KiB。");
  }

  const extension = file.name.toLocaleLowerCase("en-US").match(/\.(txt|md)$/u)?.[1];
  if (extension !== "txt" && extension !== "md") {
    throw new Error("只支持 .txt 或 .md 文本文件。");
  }

  let rawText: string;
  try {
    rawText = await file.text();
  } catch {
    throw new Error("浏览器未能读取这个文本文件，请重新选择。");
  }

  return {
    fileName: file.name,
    sourceType: extension,
    text: normalizeMaterialText(rawText),
  };
}

function levelChoiceFromBaseline(baseline: VocabularyBaseline): LevelChoice {
  if (baseline.kind !== "gaokao") {
    return baseline.kind;
  }
  return baseline.max_score === 120 ? "gaokao-120" : "gaokao-150";
}

function scoreFromBaseline(baseline: VocabularyBaseline): string {
  return baseline.kind === "none" ? "" : String(baseline.score);
}

function studyInputFrom(
  choice: LevelChoice,
  rawScore: string,
): StudyLevelInput {
  if (choice === "none") {
    return { kind: "none" };
  }

  if (rawScore.trim().length === 0) {
    throw new Error("请填写可用的考试分数。");
  }
  const score = Number(rawScore);
  if (!Number.isFinite(score)) {
    throw new Error("分数格式无法识别。");
  }

  switch (choice) {
    case "ielts":
      if (score < 0 || score > 9 || !Number.isInteger(score * 2)) {
        throw new Error("IELTS 分数须为 0–9，使用 0.5 分档。");
      }
      return { kind: "ielts", score };
    case "gaokao-120":
      if (!Number.isInteger(score) || score < 0 || score > 120) {
        throw new Error("高考英语分数须为 0–120 的整数。");
      }
      return { kind: "gaokao", score, max_score: 120 };
    case "gaokao-150":
      if (!Number.isInteger(score) || score < 0 || score > 150) {
        throw new Error("高考英语分数须为 0–150 的整数。");
      }
      return { kind: "gaokao", score, max_score: 150 };
    case "cet4":
    case "cet6":
      if (!Number.isInteger(score) || score < 0 || score > 710) {
        throw new Error("四六级分数须为 0–710 的整数。");
      }
      return { kind: choice, score };
  }
}

function scoreField(choice: LevelChoice): {
  label: string;
  max: number;
  step: number;
} | null {
  switch (choice) {
    case "ielts":
      return { label: "当前 IELTS 分数", max: 9, step: 0.5 };
    case "gaokao-120":
      return { label: "高考英语分数（120 分制）", max: 120, step: 1 };
    case "gaokao-150":
      return { label: "高考英语分数（150 分制）", max: 150, step: 1 };
    case "cet4":
      return { label: "CET-4 分数", max: 710, step: 1 };
    case "cet6":
      return { label: "CET-6 分数", max: 710, step: 1 };
    case "none":
      return null;
  }
}

function messageFrom(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return fallback;
}

function defaultExtractor(
  request: VocabularyExtractionRequest,
): Promise<VocabularyExtractionResponse> {
  return vocabularyApi.extract(request);
}

function cardKindLabel(kind: VocabularyCardKind): string {
  switch (kind) {
    case "word":
      return "单词";
    case "phrase":
      return "词组";
    case "sentence":
      return "句子";
  }
}

function cardStateLabel(card: VocabularyCard): string {
  switch (card.state) {
    case "new":
      return "未复习";
    case "learning":
      return "学习中";
    case "known":
      return "已记住";
  }
}

function materialTitleFromFile(fileName: string): string {
  return fileName.replace(/\.(?:txt|md)$/iu, "").trim();
}

function emptyManualCard(): Omit<VocabularyCardInput, "origin"> {
  return {
    material_id: null,
    kind: "phrase",
    target: "",
    meaning_en: "",
    meaning_zh: "",
    source_excerpt: "",
    example: "",
    collocations: [],
    common_confusion: "",
    recall_prompt: "",
  };
}

export function VocabularyPage({
  storage,
  extractor = defaultExtractor,
}: VocabularyPageProps) {
  const store = useMemo(
    () => createVocabularyWorkspaceStore(storage),
    [storage],
  );
  const [workspace, setWorkspace] = useState<VocabularyWorkspace>(() =>
    store.load(),
  );
  const [activeTab, setActiveTab] = useState<VocabularyTab>(() =>
    workspace.cards.length > 0 ? "review" : "extract",
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [levelChoice, setLevelChoice] = useState<LevelChoice>(() =>
    levelChoiceFromBaseline(workspace.baseline),
  );
  const [score, setScore] = useState(() => scoreFromBaseline(workspace.baseline));
  const [baselineStatus, setBaselineStatus] = useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = useState(false);

  const [materialTitle, setMaterialTitle] = useState("");
  const [materialText, setMaterialText] = useState("");
  const [materialSource, setMaterialSource] =
    useState<VocabularyMaterialSource>("paste");
  const [materialFileName, setMaterialFileName] = useState<string | undefined>();
  const [materialStatus, setMaterialStatus] = useState<string | null>(null);
  const [materialError, setMaterialError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [manualCard, setManualCard] = useState(emptyManualCard);
  const [manualCollocations, setManualCollocations] = useState("");
  const [manualStatus, setManualStatus] = useState<string | null>(null);

  const [reviewIndex, setReviewIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  useEffect(() => {
    const next = store.load();
    setWorkspace(next);
    setActiveTab(next.cards.length > 0 ? "review" : "extract");
    setLevelChoice(levelChoiceFromBaseline(next.baseline));
    setScore(scoreFromBaseline(next.baseline));
    setEditingBaseline(false);
  }, [store]);

  const currentScoreField = scoreField(levelChoice);
  const baselinePreview = useMemo(() => {
    try {
      return estimateStudyBase(studyInputFrom(levelChoice, score));
    } catch {
      return null;
    }
  }, [levelChoice, score]);

  const reviewCards = useMemo(
    () => listDueVocabularyCards(workspace, new Date().toISOString()),
    [workspace],
  );
  const reviewCard = reviewCards[reviewIndex] ?? null;

  useEffect(() => {
    if (reviewCards.length === 0) {
      setReviewIndex(0);
      setRevealed(false);
      return;
    }
    if (reviewIndex >= reviewCards.length) {
      setReviewIndex(reviewCards.length - 1);
      setRevealed(false);
    }
  }, [reviewCards.length, reviewIndex]);

  function saveBaseline(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setBaselineStatus(null);
    try {
      const next = store.setBaseline(studyInputFrom(levelChoice, score));
      setWorkspace(next);
      setBaselineStatus("已保存");
      setEditingBaseline(false);
    } catch (error) {
      setBaselineStatus(messageFrom(error, "学习基线未能保存。"));
    }
  }

  async function selectTextFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setMaterialStatus(null);
    setMaterialError(null);
    if (file === undefined) {
      return;
    }

    try {
      const contents = await readVocabularyFile(file);
      setMaterialText(contents.text);
      setMaterialSource(contents.sourceType);
      setMaterialFileName(contents.fileName);
      if (materialTitle.trim().length === 0) {
        setMaterialTitle(materialTitleFromFile(contents.fileName));
      }
      setMaterialStatus(`已读入 ${contents.fileName}。`);
    } catch (error) {
      input.value = "";
      setMaterialError(messageFrom(error, "文本文件未能读取。"));
    }
  }

  function clearMaterialDraft(): void {
    setMaterialTitle("");
    setMaterialText("");
    setMaterialSource("paste");
    setMaterialFileName(undefined);
    setMaterialStatus(null);
    setMaterialError(null);
    if (fileInputRef.current !== null) {
      fileInputRef.current.value = "";
    }
  }

  async function extractMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (extracting) {
      return;
    }

    setMaterialStatus(null);
    setMaterialError(null);

    let text: string;
    try {
      text = normalizeMaterialText(materialText);
    } catch (error) {
      setMaterialError(messageFrom(error, "文本内容无法解析。"));
      return;
    }

    const title =
      materialTitle.trim() || `学习材料 ${workspace.materials.length + 1}`;
    let material = workspace.materials.find(
      (savedMaterial) =>
        savedMaterial.title === title && savedMaterial.text === text,
    );
    if (
      material === undefined &&
      workspace.materials.length >= VOCABULARY_MATERIAL_LIMIT
    ) {
      setMaterialError("材料已满，请先删除一份。");
      return;
    }

    setExtracting(true);
    try {
      let withMaterial = workspace;
      if (material === undefined) {
        withMaterial = store.addMaterial({
          title,
          text,
          source_type: materialSource,
          ...(materialFileName === undefined
            ? {}
            : { file_name: materialFileName }),
        });
        material = withMaterial.materials.at(-1);
        if (material === undefined) {
          throw new Error("材料未能保存。");
        }
        setWorkspace(withMaterial);
      }
      const materialId = material.id;
      setManualCard((current) => ({ ...current, material_id: materialId }));

      const extraction = await extractor({
        baseline_band: workspace.baseline.study_base_band,
        ...(materialTitle.trim().length === 0
          ? {}
          : { material_title: materialTitle.trim() }),
        text,
        max_items: 10,
      });
      const next = store.addCards(
        extraction.items.map((item) => ({
          material_id: materialId,
          kind: item.kind,
          target: item.target,
          meaning_en: item.meaning_en,
          meaning_zh: item.meaning_zh,
          source_excerpt: item.source_excerpt,
          example: item.example,
          collocations: item.collocations,
          common_confusion: item.common_confusion,
          recall_prompt: item.recall_prompt,
          origin: "ai" as const,
        })),
      );
      const addedCount = next.cards.length - withMaterial.cards.length;
      setWorkspace(next);
      setMaterialStatus(`已保存 ${addedCount} 张新卡片`);
      if (addedCount > 0) {
        setReviewIndex(0);
        setRevealed(false);
        selectTab("review", true);
      }
    } catch (error) {
      const savedWorkspace = store.load();
      setWorkspace(savedWorkspace);
      const message = messageFrom(error, "AI 摘录未能完成，请稍后重试。");
      setMaterialError(
        savedWorkspace.materials.some(
          (savedMaterial) =>
            savedMaterial.title === title && savedMaterial.text === text,
        )
          ? `材料已保存。${message}`
          : message,
      );
    } finally {
      setExtracting(false);
    }
  }

  function deleteMaterial(materialId: string): void {
    try {
      const next = store.deleteMaterial(materialId);
      setWorkspace(next);
      setManualCard((current) =>
        current.material_id === materialId
          ? { ...current, material_id: null }
          : current,
      );
      setMaterialStatus("已删除材料和关联卡片");
      setMaterialError(null);
    } catch (error) {
      setMaterialError(messageFrom(error, "材料未能删除。"));
    }
  }

  function addManualCard(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setManualStatus(null);
    if (manualCard.target.trim().length === 0) {
      setManualStatus("请填写需要记忆的单词、词组或句子。");
      return;
    }

    try {
      const next = store.addCards({
        ...manualCard,
        target: manualCard.target.trim(),
        collocations: manualCollocations
          .split(/[,，\n]/u)
          .map((item) => item.trim())
          .filter(Boolean),
        origin: "manual",
      });
      const added = next.cards.length > workspace.cards.length;
      setWorkspace(next);
      if (added) {
        setManualCard(emptyManualCard());
        setManualCollocations("");
        setManualStatus("已添加卡片");
      } else {
        setManualStatus("相同类型与内容的卡片已经存在。");
      }
    } catch (error) {
      setManualStatus(messageFrom(error, "卡片未能保存。"));
    }
  }

  function deleteCard(cardId: string): void {
    try {
      const next = store.deleteCard(cardId);
      setWorkspace(next);
      if (next.cards.length === 0) {
        selectTab("extract", true);
      }
      setManualStatus("卡片已删除。");
    } catch (error) {
      setManualStatus(messageFrom(error, "卡片未能删除。"));
    }
  }

  function moveReview(direction: -1 | 1): void {
    setReviewIndex((current) =>
      Math.max(0, Math.min(reviewCards.length - 1, current + direction)),
    );
    setRevealed(false);
    setReviewStatus(null);
  }

  function toggleReviewCard(): void {
    setRevealed((current) => !current);
    setReviewStatus(null);
  }

  function handleReviewCardKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleReviewCard();
    }
  }

  function rateReview(outcome: VocabularyReviewOutcome): void {
    if (reviewCard === null) {
      return;
    }
    try {
      const next = store.reviewCard(reviewCard.id, outcome);
      setWorkspace(next);
      setReviewStatus(
        outcome === "remembered"
          ? "已记住，已安排下次复习。"
          : "10 分钟后再次复习。",
      );
      setRevealed(false);
      const nextCards = listDueVocabularyCards(
        next,
        new Date().toISOString(),
      );
      setReviewIndex((current) =>
        Math.max(0, Math.min(current, nextCards.length - 1)),
      );
    } catch (error) {
      setReviewStatus(messageFrom(error, "复习状态未能保存。"));
    }
  }

  const stateCounts = workspace.cards.reduce(
    (counts, card) => ({ ...counts, [card.state]: counts[card.state] + 1 }),
    { new: 0, learning: 0, known: 0 },
  );

  function selectTab(tab: VocabularyTab, focus = false): void {
    setActiveTab(tab);
    if (!focus) {
      return;
    }
    const index = VOCABULARY_TABS.findIndex((candidate) => candidate.id === tab);
    tabRefs.current[index]?.focus();
  }

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % VOCABULARY_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + VOCABULARY_TABS.length) % VOCABULARY_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = VOCABULARY_TABS.length - 1;
    }

    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    selectTab(VOCABULARY_TABS[nextIndex]!.id, true);
  }

  return (
    <div className="page page--vocabulary">
      <header className="page-header vocabulary-opener">
        <div className="page-header__copy">
          <p className="eyebrow">VOCABULARY WORKBENCH</p>
          <h1>词汇</h1>
          <p>把文章变成可复习的卡片。</p>
        </div>
        <MediaFrame
          {...STUDY_PHOTOS.vocabulary}
          aspect="thumbnail"
          className="vocabulary-opener__media"
          label="Vocabulary visual"
        />
      </header>

      <ReviewSectionNav current="vocabulary" />

      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        <span>{materialStatus ?? ""}</span>
        <span>{manualStatus ?? ""}</span>
      </div>

      <div className="page-section vocabulary-flow">
        <section className="vocabulary-baseline-panel" aria-labelledby="vocabulary-level-title">
          <header className="vocabulary-inline-heading">
            <div>
              <h2 id="vocabulary-level-title">学习基线</h2>
              <p>IELTS {workspace.baseline.study_base_band.toFixed(1)}</p>
            </div>
            {!editingBaseline ? (
              <button
                className="button button--quiet"
                type="button"
                onClick={() => {
                  setEditingBaseline(true);
                  setBaselineStatus(null);
                }}
              >
                修改
              </button>
            ) : null}
          </header>
          {editingBaseline ? (
            <form className="vocabulary-form" onSubmit={saveBaseline}>
              <div className="vocabulary-form__row">
                <label className="field">
                  <span>成绩依据</span>
                  <select
                    value={levelChoice}
                    onChange={(event) => {
                      setLevelChoice(event.currentTarget.value as LevelChoice);
                      setScore("");
                      setBaselineStatus(null);
                    }}
                  >
                    <option value="ielts">IELTS</option>
                    <option value="gaokao-120">高考英语 · 120 分制</option>
                    <option value="gaokao-150">高考英语 · 150 分制</option>
                    <option value="cet4">CET-4</option>
                    <option value="cet6">CET-6</option>
                    <option value="none">没有可用分数</option>
                  </select>
                </label>
                {currentScoreField !== null ? (
                  <label className="field">
                    <span>{currentScoreField.label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={currentScoreField.max}
                      step={currentScoreField.step}
                      value={score}
                      onChange={(event) => {
                        setScore(event.currentTarget.value);
                        setBaselineStatus(null);
                      }}
                      required
                    />
                  </label>
                ) : (
                  <p className="form-hint">暂按 IELTS 4.0 选词。</p>
                )}
              </div>

              <dl className="vocabulary-baseline">
                <div>
                  <dt>摘录难度</dt>
                  <dd>根据当前成绩保守设置</dd>
                </div>
                <div className="vocabulary-baseline__band">
                  {baselinePreview?.toFixed(1) ?? "—"}
                </div>
              </dl>

              <div className="vocabulary-form__actions">
                <button
                  className="button button--primary"
                  type="submit"
                  aria-label="保存学习基线"
                >
                  保存
                </button>
                {workspace.baseline.kind !== "none" ? (
                  <button
                    className="button button--quiet"
                    type="button"
                    onClick={() => setEditingBaseline(false)}
                  >
                    取消
                  </button>
                ) : null}
              </div>
              {baselineStatus !== null ? (
                <p className="vocabulary-status" role="status">
                  {baselineStatus}
                </p>
              ) : null}
            </form>
          ) : baselineStatus !== null ? (
            <p className="vocabulary-status" role="status">
              {baselineStatus}
            </p>
          ) : null}
        </section>

        <div
          className="vocabulary-tabs"
          role="tablist"
          aria-label="词汇工作区"
        >
          {VOCABULARY_TABS.map((tab, index) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                id={`vocabulary-${tab.id}-tab`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`vocabulary-${tab.id}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {tab.label}
                {tab.id === "review" && workspace.cards.length > 0 ? (
                  <span aria-label={`${reviewCards.length} 张到期卡片`}>
                    {reviewCards.length}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <section
          className="vocabulary-tab-panel"
          id="vocabulary-extract-panel"
          role="tabpanel"
          aria-labelledby="vocabulary-extract-tab"
          hidden={activeTab !== "extract"}
        >
        <section className="vocabulary-step" aria-labelledby="vocabulary-material-title">
          <div className="vocabulary-step__heading">
            <h2 id="vocabulary-material-title">摘录</h2>
          </div>
          <div className="vocabulary-step__body">
            <form className="vocabulary-form" onSubmit={(event) => void extractMaterial(event)}>
              <label className="field">
                <span>材料名称</span>
                <input
                  type="text"
                  maxLength={180}
                  value={materialTitle}
                  onChange={(event) => setMaterialTitle(event.currentTarget.value)}
                  placeholder="例如：The Economist · Urban heat"
                />
              </label>
              <label className="field">
                <span>正文</span>
                <textarea
                  className="vocabulary-material-text"
                  value={materialText}
                  maxLength={MAX_MATERIAL_CHARACTERS}
                  rows={14}
                  onChange={(event) => {
                    setMaterialText(event.currentTarget.value);
                    if (materialFileName === undefined) {
                      setMaterialSource("paste");
                    }
                    setMaterialStatus(null);
                    setMaterialError(null);
                  }}
                  placeholder="在这里粘贴英文文章、播客转写或视频字幕……"
                  required
                />
              </label>
              <div className="vocabulary-form__actions">
                <label className="vocabulary-file">
                  选择 txt / md
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    onChange={(event) => void selectTextFile(event)}
                  />
                </label>
                <button
                  className="button button--primary"
                  type="submit"
                  disabled={extracting}
                  aria-label="AI 摘录并保存卡片"
                >
                  {extracting ? "正在摘录…" : "AI 摘录"}
                </button>
                <button
                  className="button button--quiet"
                  type="button"
                  onClick={clearMaterialDraft}
                >
                  清空
                </button>
                <p className="form-hint">
                  {materialText.length} / {MAX_MATERIAL_CHARACTERS}
                </p>
              </div>
              {materialStatus !== null ? (
                <p className="vocabulary-status" data-tone="success">
                  {materialStatus}
                </p>
              ) : null}
              {materialError !== null ? (
                <p className="vocabulary-status" data-tone="error" role="alert">
                  {materialError}
                </p>
              ) : null}
            </form>

            {workspace.materials.length > 0 ? (
              <ol className="vocabulary-card-list" aria-label="已保存材料">
                {workspace.materials.map((material) => (
                  <li key={material.id}>
                    <div className="vocabulary-card-list__copy">
                      <h3>{material.title}</h3>
                      <p>{material.text.length} 字符 · {material.file_name ?? "粘贴文本"}</p>
                      <p className="vocabulary-card-list__kind">
                        {material.source_type}
                      </p>
                    </div>
                    <button
                      className="vocabulary-card-list__remove"
                      type="button"
                      onClick={() => deleteMaterial(material.id)}
                      aria-label={`删除材料及关联卡片：${material.title}`}
                    >
                      删除
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        </section>
        </section>

        <section
          className="vocabulary-tab-panel"
          id="vocabulary-manage-panel"
          role="tabpanel"
          aria-labelledby="vocabulary-manage-tab"
          hidden={activeTab !== "manage"}
        >
        <section className="vocabulary-step" aria-labelledby="vocabulary-cards-title">
          <div className="vocabulary-step__heading">
            <h2 id="vocabulary-cards-title">卡片</h2>
            <p>{workspace.cards.length} 张</p>
          </div>
          <div className="vocabulary-step__body">
            {workspace.cards.length === 0 ? (
              <p className="vocabulary-empty">摘录材料或手动添加卡片。</p>
            ) : (
              <ol className="vocabulary-card-list">
                {workspace.cards.map((card) => (
                  <li key={card.id}>
                    <div className="vocabulary-card-list__copy">
                      <h3>{card.target}</h3>
                      <p>{card.meaning_zh || card.meaning_en || "尚未添加释义"}</p>
                      <p className="vocabulary-card-list__kind">
                        {cardKindLabel(card.kind)} · {card.origin === "ai" ? "AI 摘录" : "手动添加"} · {cardStateLabel(card)}
                      </p>
                    </div>
                    <button
                      className="vocabulary-card-list__remove"
                      type="button"
                      onClick={() => deleteCard(card.id)}
                      aria-label={`删除卡片：${card.target}`}
                    >
                      删除
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <details className="vocabulary-manual">
              <summary>手动添加漏网内容</summary>
              <form className="vocabulary-form" onSubmit={addManualCard}>
                <div className="vocabulary-form__row">
                  <label className="field">
                    <span>类型</span>
                    <select
                      value={manualCard.kind}
                      onChange={(event) => {
                        const kind = event.currentTarget.value as VocabularyCardKind;
                        setManualCard((current) => ({
                          ...current,
                          kind,
                        }));
                      }}
                    >
                      <option value="word">单词</option>
                      <option value="phrase">词组</option>
                      <option value="sentence">句子</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>来源材料</span>
                    <select
                      value={manualCard.material_id ?? ""}
                      onChange={(event) => {
                        const materialId = event.currentTarget.value || null;
                        setManualCard((current) => ({
                          ...current,
                          material_id: materialId,
                        }));
                      }}
                    >
                      <option value="">不关联材料</option>
                      {workspace.materials.map((material) => (
                        <option key={material.id} value={material.id}>
                          {material.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>卡片正面</span>
                  <input
                    type="text"
                    maxLength={240}
                    value={manualCard.target}
                    onChange={(event) => {
                      const target = event.currentTarget.value;
                      setManualCard((current) => ({
                        ...current,
                        target,
                      }));
                    }}
                    placeholder="word, phrase or sentence"
                    required
                  />
                </label>
                <div className="vocabulary-form__row">
                  <label className="field">
                    <span>英文释义</span>
                    <textarea
                      rows={3}
                      value={manualCard.meaning_en}
                      onChange={(event) => {
                        const meaningEn = event.currentTarget.value;
                        setManualCard((current) => ({
                          ...current,
                          meaning_en: meaningEn,
                        }));
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>中文辨析</span>
                    <textarea
                      rows={3}
                      value={manualCard.meaning_zh}
                      onChange={(event) => {
                        const meaningZh = event.currentTarget.value;
                        setManualCard((current) => ({
                          ...current,
                          meaning_zh: meaningZh,
                        }));
                      }}
                    />
                  </label>
                </div>
                <label className="field">
                  <span>原文短语境</span>
                  <textarea
                  rows={3}
                  value={manualCard.source_excerpt}
                  onChange={(event) => {
                    const sourceExcerpt = event.currentTarget.value;
                    setManualCard((current) => ({
                      ...current,
                      source_excerpt: sourceExcerpt,
                    }));
                  }}
                  />
                </label>
                <div className="vocabulary-form__row">
                  <label className="field">
                    <span>例句</span>
                    <textarea
                      rows={3}
                      value={manualCard.example}
                      onChange={(event) => {
                        const example = event.currentTarget.value;
                        setManualCard((current) => ({
                          ...current,
                          example,
                        }));
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>搭配（逗号或换行分隔）</span>
                    <textarea
                      rows={3}
                      value={manualCollocations}
                      onChange={(event) => setManualCollocations(event.currentTarget.value)}
                    />
                  </label>
                </div>
                <div className="vocabulary-form__row">
                  <label className="field">
                    <span>易混点</span>
                    <textarea
                      rows={3}
                      value={manualCard.common_confusion}
                      onChange={(event) => {
                        const commonConfusion = event.currentTarget.value;
                        setManualCard((current) => ({
                          ...current,
                          common_confusion: commonConfusion,
                        }));
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>主动回忆提示</span>
                    <textarea
                      rows={3}
                      value={manualCard.recall_prompt}
                      onChange={(event) => {
                        const recallPrompt = event.currentTarget.value;
                        setManualCard((current) => ({
                          ...current,
                          recall_prompt: recallPrompt,
                        }));
                      }}
                    />
                  </label>
                </div>
                <div className="vocabulary-form__actions">
                  <button className="button button--primary" type="submit">
                    添加卡片
                  </button>
                </div>
                {manualStatus !== null ? (
                  <p className="vocabulary-status">
                    {manualStatus}
                  </p>
                ) : null}
              </form>
            </details>
          </div>
        </section>
        </section>

        <section
          className="vocabulary-tab-panel"
          id="vocabulary-review-panel"
          role="tabpanel"
          aria-labelledby="vocabulary-review-tab"
          hidden={activeTab !== "review"}
        >
        {workspace.cards.length > 0 ? (
          <section className="vocabulary-step" aria-labelledby="vocabulary-review-title">
            <div className="vocabulary-step__heading">
              <h2 id="vocabulary-review-title">复习</h2>
              <p>
                {stateCounts.new} 未复习 · {stateCounts.learning} 学习中 · {stateCounts.known} 已记住
              </p>
            </div>
            <div className="vocabulary-step__body">

            {reviewCard === null ? (
              <p className="vocabulary-empty">本次到期已完成</p>
            ) : (
              <>
                <article
                  className="vocabulary-review-card"
                  role="button"
                  tabIndex={0}
                  aria-expanded={revealed}
                  aria-label={`${revealed ? "隐藏" : "查看"}卡片释义：${reviewCard.target}`}
                  onClick={toggleReviewCard}
                  onKeyDown={handleReviewCardKeyDown}
                >
                  {!revealed ? (
                    <div className="vocabulary-review-card__front">
                      <p className="vocabulary-review-card__label">
                        {cardKindLabel(reviewCard.kind)} · {reviewIndex + 1} / {reviewCards.length}
                      </p>
                      <h3>{reviewCard.target}</h3>
                      <p className="vocabulary-review-card__prompt">
                        {reviewCard.recall_prompt || "先说出含义和一个自然用法，再查看背面。"}
                      </p>
                    </div>
                  ) : (
                    <div className="vocabulary-review-card__back">
                      <p className="vocabulary-review-card__label">释义</p>
                      <h3>{reviewCard.target}</h3>
                      <p className="vocabulary-review-card__meaning">
                        {reviewCard.meaning_en || reviewCard.meaning_zh || "尚未添加释义"}
                      </p>
                      {reviewCard.meaning_zh && reviewCard.meaning_en ? (
                        <p>{reviewCard.meaning_zh}</p>
                      ) : null}
                      <div className="vocabulary-review-card__details">
                        {reviewCard.source_excerpt ? (
                          <p><strong>Source</strong>{reviewCard.source_excerpt}</p>
                        ) : null}
                        {reviewCard.example ? (
                          <p><strong>Example</strong>{reviewCard.example}</p>
                        ) : null}
                        {reviewCard.collocations.length > 0 ? (
                          <p><strong>Collocations</strong>{reviewCard.collocations.join(" · ")}</p>
                        ) : null}
                        {reviewCard.common_confusion ? (
                          <p><strong>Distinction</strong>{reviewCard.common_confusion}</p>
                        ) : null}
                      </div>
                    </div>
                  )}
                </article>

                <div className="vocabulary-review-controls">
                  <div className="vocabulary-review-controls__move">
                    <button
                      className="button button--quiet"
                      type="button"
                      onClick={() => moveReview(-1)}
                      disabled={reviewIndex === 0}
                    >
                      上一张
                    </button>
                    <button
                      className="button button--quiet"
                      type="button"
                      onClick={() => moveReview(1)}
                      disabled={reviewIndex >= reviewCards.length - 1}
                    >
                      下一张
                    </button>
                  </div>
                  <div className="vocabulary-review-controls__rate">
                    <button
                      className="button button--quiet"
                      type="button"
                      onClick={() => rateReview("again")}
                      disabled={!revealed}
                    >
                      还没记住
                    </button>
                    <button
                      className="button button--primary"
                      type="button"
                      onClick={() => rateReview("remembered")}
                      disabled={!revealed}
                    >
                      记住了
                    </button>
                  </div>
                </div>
                {reviewStatus !== null ? (
                  <p className="vocabulary-status" role="status">
                    {reviewStatus}
                  </p>
                ) : null}
              </>
            )}
            </div>
          </section>
        ) : (
          <section className="vocabulary-step vocabulary-empty-state" aria-labelledby="vocabulary-review-title">
            <h2 id="vocabulary-review-title">还没有复习卡片</h2>
            <p>粘贴一篇英文材料，让 AI 摘录值得记住的词汇与表达。</p>
            <button
              className="button button--primary"
              type="button"
              onClick={() => selectTab("extract", true)}
            >
              去 AI 摘录
            </button>
          </section>
        )}
        </section>
      </div>
    </div>
  );
}
