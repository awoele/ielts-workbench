import type { ElementType, ReactNode } from "react";

import { MediaFrame } from "../MediaFrame";
import { ArticleMeta } from "./ArticleMeta";
import {
  handleEditorialLink,
  type EditorialNavigateHandler,
  type EditorialStory,
} from "./types";

export interface EditorialStoryCardProps {
  readonly story: EditorialStory;
  readonly eager?: boolean;
  readonly headingLevel?: 2 | 3 | 4;
  readonly className?: string;
  readonly actions?: ReactNode;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function EditorialStoryCard({
  story,
  eager = false,
  headingLevel = 3,
  className,
  actions,
  onNavigate,
}: EditorialStoryCardProps) {
  const Heading = `h${headingLevel}` as ElementType;
  const classes = ["editorial-story-card", className]
    .filter(Boolean)
    .join(" ");
  const open = story.href
    ? (event: React.MouseEvent<HTMLAnchorElement>) =>
        handleEditorialLink(event, story.href!, onNavigate)
    : undefined;

  return (
    <article
      className={classes}
      data-editorial-story={story.id}
    >
      {story.href ? (
        <a
          aria-hidden="true"
          className="editorial-story-card__media-link"
          href={story.href}
          onClick={open}
          tabIndex={-1}
        >
          <MediaFrame
            {...story.photo}
            aspect="feed"
            eager={eager}
          />
        </a>
      ) : (
        <MediaFrame {...story.photo} aspect="feed" eager={eager} />
      )}

      <div className="editorial-story-card__body">
        <p className="editorial-story-card__category">{story.category}</p>
        {story.meta ? <ArticleMeta items={story.meta} /> : null}
        <Heading className="editorial-story-card__title">
          {story.href ? (
            <a href={story.href} onClick={open}>
              {story.title}
            </a>
          ) : (
            story.title
          )}
        </Heading>
        {story.summary ? (
          <p className="editorial-story-card__summary">{story.summary}</p>
        ) : null}
        {story.actionLabel || actions ? (
          <footer className="editorial-story-card__actions">
            {story.actionLabel && story.href ? (
              <a href={story.href} onClick={open}>
                {story.actionLabel}
              </a>
            ) : null}
            {actions}
          </footer>
        ) : null}
      </div>
    </article>
  );
}
