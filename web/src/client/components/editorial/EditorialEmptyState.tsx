import {
  handleEditorialLink,
  type EditorialNavigateHandler,
} from "./types";

export interface EditorialEmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly actionLabel?: string;
  readonly actionHref?: string;
  readonly onAction?: () => void;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function EditorialEmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
  onNavigate,
}: EditorialEmptyStateProps) {
  return (
    <section className="editorial-empty-state" aria-label={title}>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {actionLabel && onAction ? (
        <button type="button" onClick={onAction}>
          {actionLabel}
        </button>
      ) : actionLabel && actionHref ? (
        <a
          href={actionHref}
          onClick={(event) =>
            handleEditorialLink(event, actionHref, onNavigate)
          }
        >
          {actionLabel}
        </a>
      ) : null}
    </section>
  );
}
