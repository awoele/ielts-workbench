import type { CatalogSourceClass } from "../../shared/catalog";

export interface SourceBadgeProps {
  sourceClass: CatalogSourceClass;
  className?: string;
}

const sourceLabels: Record<CatalogSourceClass, string> = {
  official_sample: "官方样题",
  synthetic: "原创练习",
};

export function SourceBadge({ sourceClass, className }: SourceBadgeProps) {
  const classes = ["source-badge", className].filter(Boolean).join(" ");

  return (
    <span className={classes} data-source-class={sourceClass}>
      <span className="source-badge__mark" aria-hidden="true" />
      <span>{sourceLabels[sourceClass]}</span>
    </span>
  );
}
