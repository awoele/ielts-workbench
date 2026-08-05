import { MediaFrame } from "../MediaFrame";
import { ArticleMeta } from "./ArticleMeta";
import {
  handleEditorialLink,
  type EditorialNavigateHandler,
  type EditorialStory,
} from "./types";

export interface LeadStoryProps {
  readonly story: EditorialStory;
  readonly variant?: "primary" | "secondary";
  readonly eager?: boolean;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function LeadStory({
  story,
  variant = "secondary",
  eager = false,
  onNavigate,
}: LeadStoryProps) {
  const Heading = variant === "primary" ? "h1" : "h2";
  const content = (
    <>
      <MediaFrame {...story.photo} aspect="hero" eager={eager} />
      <span className="lead-story__shade" aria-hidden="true" />
      <div className="lead-story__copy">
        <span className="lead-story__category">{story.category}</span>
        {story.meta ? <ArticleMeta items={story.meta} label="练习信息" /> : null}
        <Heading className="lead-story__title">{story.title}</Heading>
        {story.summary ? (
          <span className="lead-story__summary">{story.summary}</span>
        ) : null}
        {story.actionLabel ? (
          <span className="lead-story__action">{story.actionLabel}</span>
        ) : null}
      </div>
    </>
  );

  return (
    <article
      className={`lead-story lead-story--${variant}`}
      data-editorial-story={story.id}
    >
      {story.href ? (
        <a
          aria-label={`${story.actionLabel ?? "打开"}：${story.title}`}
          className="lead-story__link"
          href={story.href}
          onClick={(event) =>
            handleEditorialLink(event, story.href!, onNavigate)
          }
        >
          {content}
        </a>
      ) : (
        <div className="lead-story__link">{content}</div>
      )}
    </article>
  );
}

export interface LeadMosaicProps {
  readonly primary: EditorialStory;
  readonly secondary: readonly EditorialStory[];
  readonly onNavigate?: EditorialNavigateHandler;
}

export function LeadMosaic({
  primary,
  secondary,
  onNavigate,
}: LeadMosaicProps) {
  const visibleSecondary = secondary.slice(0, 2);

  return (
    <section
      aria-label="重点学习"
      className="lead-mosaic"
      data-lead-mosaic
      data-secondary-count={visibleSecondary.length}
    >
      <LeadStory
        eager
        onNavigate={onNavigate}
        story={primary}
        variant="primary"
      />
      {visibleSecondary.length > 0 ? (
        <div className="lead-mosaic__secondary">
          {visibleSecondary.map((story) => (
            <LeadStory
              key={story.id}
              onNavigate={onNavigate}
              story={story}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
