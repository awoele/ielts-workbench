import type { CatalogItem, CatalogSkill } from "../../shared/catalog";
import type { PracticeSetSummary } from "../../shared/practice";
import {
  getLivePracticeItemOwner,
  type LivePracticeItem,
} from "./live-practice-items";

export type PracticeIndexKind = "direct" | "official" | "website";
export type PracticeIndexKindFilter = "all" | PracticeIndexKind;
export type PracticeIndexSkillFilter = "all" | CatalogSkill;

interface PracticeIndexBase {
  readonly id: string;
  readonly kind: PracticeIndexKind;
  readonly title: string;
  readonly skills: readonly CatalogSkill[];
  readonly taskType: string;
  readonly sourceLabel: string;
  readonly questionCount: number | null;
  readonly selfCheck: boolean;
}

export interface DirectPracticeIndexItem extends PracticeIndexBase {
  readonly kind: "direct";
  readonly set: PracticeSetSummary;
}

export interface OfficialPracticeIndexItem extends PracticeIndexBase {
  readonly kind: "official";
  readonly item: CatalogItem;
}

export interface WebsitePracticeIndexItem extends PracticeIndexBase {
  readonly kind: "website";
  readonly item: LivePracticeItem;
}

export type PracticeIndexItem =
  | DirectPracticeIndexItem
  | OfficialPracticeIndexItem
  | WebsitePracticeIndexItem;

export interface PracticeIndexFilters {
  readonly query: string;
  readonly kind: PracticeIndexKindFilter;
  readonly skill: PracticeIndexSkillFilter;
}

export interface PracticeIndexTotals {
  readonly items: number;
  readonly countedQuestions: number;
  readonly direct: number;
  readonly official: number;
  readonly website: number;
}

export interface PaginatedPracticeIndex {
  readonly items: readonly PracticeIndexItem[];
  readonly page: number;
  readonly pageCount: number;
  readonly totalItems: number;
}

export function buildPracticeIndex(
  directSets: readonly PracticeSetSummary[],
  catalogItems: readonly CatalogItem[],
  websiteItems: readonly LivePracticeItem[],
): PracticeIndexItem[] {
  const officialItems: OfficialPracticeIndexItem[] = catalogItems
    .filter((item) => item.source_class === "official_sample")
    .map((item) => ({
      id: `official:${item.exercise_id}`,
      kind: "official",
      title: item.title,
      skills: [item.skill],
      taskType: item.task_type,
      sourceLabel: "IELTS.org",
      questionCount: item.question_count,
      selfCheck: item.marking_mode === "self_review",
      item,
    }));

  const directItems: DirectPracticeIndexItem[] = directSets.map((set) => ({
    id: `direct:${set.set_id}`,
    kind: "direct",
    title: set.title,
    skills: [set.skill],
    taskType: set.task_types.join(" / "),
    sourceLabel: "站内原创",
    questionCount: set.question_count,
    selfCheck: true,
    set,
  }));

  const externalItems: WebsitePracticeIndexItem[] = websiteItems.map((item) => ({
    id: `website:${item.id}`,
    kind: "website",
    title: item.title,
    skills: item.skills,
    taskType: item.taskType,
    sourceLabel: getLivePracticeItemOwner(item),
    questionCount: null,
    selfCheck: item.selfCheck,
    item,
  }));

  return [...directItems, ...officialItems, ...externalItems];
}

export function findPracticeItem(
  items: readonly PracticeIndexItem[],
  contentId: string,
): PracticeIndexItem | null {
  return items.find((item) => item.id === contentId) ?? null;
}

export function filterPracticeIndex(
  items: readonly PracticeIndexItem[],
  filters: PracticeIndexFilters,
): PracticeIndexItem[] {
  const normalizedQuery = filters.query.trim().toLocaleLowerCase("en");

  return items.filter((item) => {
    if (filters.kind !== "all" && item.kind !== filters.kind) {
      return false;
    }
    if (filters.skill !== "all" && !item.skills.includes(filters.skill)) {
      return false;
    }
    if (normalizedQuery.length === 0) {
      return true;
    }

    return [
      item.title,
      item.taskType,
      item.sourceLabel,
      item.skills.join(" "),
    ]
      .join(" ")
      .toLocaleLowerCase("en")
      .includes(normalizedQuery);
  });
}

export function paginatePracticeIndex(
  items: readonly PracticeIndexItem[],
  requestedPage: number,
  pageSize: number,
): PaginatedPracticeIndex {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(items.length / safePageSize));
  const page = Math.min(pageCount, Math.max(1, Math.floor(requestedPage)));
  const start = (page - 1) * safePageSize;

  return {
    items: items.slice(start, start + safePageSize),
    page,
    pageCount,
    totalItems: items.length,
  };
}

export function getPracticeIndexTotals(
  items: readonly PracticeIndexItem[],
): PracticeIndexTotals {
  return items.reduce<PracticeIndexTotals>(
    (totals, item) => ({
      items: totals.items + 1,
      countedQuestions: totals.countedQuestions + (item.questionCount ?? 0),
      direct: totals.direct + Number(item.kind === "direct"),
      official: totals.official + Number(item.kind === "official"),
      website: totals.website + Number(item.kind === "website"),
    }),
    {
      items: 0,
      countedQuestions: 0,
      direct: 0,
      official: 0,
      website: 0,
    },
  );
}
