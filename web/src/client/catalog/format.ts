import type {
  CatalogMarkingMode,
  CatalogSkill,
  CatalogSourceClass,
} from "../../shared/catalog";

export const skillLabels: Record<CatalogSkill, string> = {
  listening: "听力",
  reading: "阅读",
  writing: "写作",
  speaking: "口语",
};

export const sourceLabels: Record<CatalogSourceClass, string> = {
  synthetic: "原创诊断",
  official_sample: "IELTS 官方样题",
};

export const markingLabels: Record<CatalogMarkingMode, string> = {
  objective: "自动核对",
  self_review: "自主复核",
  coach_review: "专业反馈",
};

export function formatDuration(durationSeconds: number): string {
  const minutes = Math.max(1, Math.round(durationSeconds / 60));
  return `${minutes} 分钟`;
}

export function formatPart(part: string): string {
  return /^\d+$/u.test(part) ? `Part ${part}` : part;
}
