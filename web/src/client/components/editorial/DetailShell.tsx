import type { ReactNode } from "react";

import { ArticleMeta } from "./ArticleMeta";
import {
  handleEditorialLink,
  type EditorialNavigateHandler,
} from "./types";

export interface DetailShellProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly dek?: string;
  readonly meta?: readonly string[];
  readonly media?: ReactNode;
  readonly main: ReactNode;
  readonly rail: ReactNode;
  readonly backHref?: string;
  readonly backLabel?: string;
  readonly railLabel?: string;
  readonly className?: string;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function DetailShell({
  eyebrow,
  title,
  dek,
  meta,
  media,
  main,
  rail,
  backHref,
  backLabel = "返回列表",
  railLabel = "学习工具",
  className,
  onNavigate,
}: DetailShellProps) {
  const classes = ["detail-shell", className].filter(Boolean).join(" ");

  return (
    <section className={classes} data-detail-shell>
      <header className="detail-shell__header">
        <div className="detail-shell__topline">
          <p className="detail-shell__eyebrow">{eyebrow}</p>
          {backHref ? (
            <a
              className="detail-shell__back"
              href={backHref}
              onClick={(event) =>
                handleEditorialLink(event, backHref, onNavigate)
              }
            >
              <span aria-hidden="true">←</span> {backLabel}
            </a>
          ) : null}
        </div>
        <h1>{title}</h1>
        {dek ? <p className="detail-shell__dek">{dek}</p> : null}
        {meta ? <ArticleMeta items={meta} /> : null}
        {media ? <div className="detail-shell__media">{media}</div> : null}
      </header>
      <div className="detail-shell__columns">
        <article aria-label={title} className="detail-shell__main">
          {main}
        </article>
        <aside aria-label={railLabel} className="detail-shell__rail">
          {rail}
        </aside>
      </div>
    </section>
  );
}
