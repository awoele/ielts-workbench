export interface ArticleMetaProps {
  readonly items: readonly string[];
  readonly label?: string;
  readonly className?: string;
}

export function ArticleMeta({
  items,
  label = "内容信息",
  className,
}: ArticleMetaProps) {
  if (items.length === 0) {
    return null;
  }

  const classes = ["article-meta", className].filter(Boolean).join(" ");

  return (
    <ul aria-label={label} className={classes}>
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>{item}</li>
      ))}
    </ul>
  );
}
