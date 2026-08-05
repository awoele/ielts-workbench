import type { ElementType } from "react";

import {
  handleEditorialLink,
  type EditorialNavigateHandler,
} from "./types";

export interface EditorialSectionHeaderProps {
  readonly title: string;
  readonly eyebrow?: string;
  readonly description?: string;
  readonly actionLabel?: string;
  readonly actionHref?: string;
  readonly headingLevel?: 1 | 2 | 3;
  readonly id?: string;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function EditorialSectionHeader({
  title,
  eyebrow,
  description,
  actionLabel,
  actionHref,
  headingLevel = 2,
  id,
  onNavigate,
}: EditorialSectionHeaderProps) {
  const Heading = `h${headingLevel}` as ElementType;

  return (
    <header className="editorial-section-header">
      <div className="editorial-section-header__marker" aria-hidden="true" />
      <div className="editorial-section-header__copy">
        {eyebrow ? (
          <p className="editorial-section-header__eyebrow">{eyebrow}</p>
        ) : null}
        <Heading id={id}>{title}</Heading>
        {description ? (
          <p className="editorial-section-header__description">
            {description}
          </p>
        ) : null}
      </div>
      {actionLabel && actionHref ? (
        <a
          className="editorial-section-header__action"
          href={actionHref}
          onClick={(event) =>
            handleEditorialLink(event, actionHref, onNavigate)
          }
        >
          {actionLabel}
        </a>
      ) : null}
    </header>
  );
}
