import {
  handleEditorialLink,
  type EditorialNavigateHandler,
  type LatestStripItem,
} from "./types";

export interface LatestStripProps {
  readonly items: readonly LatestStripItem[];
  readonly ariaLabel?: string;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function LatestStrip({
  items,
  ariaLabel = "学习动态",
  onNavigate,
}: LatestStripProps) {
  return (
    <section aria-label={ariaLabel} className="latest-strip">
      <ol className="latest-strip__list">
        {items.map((item) => (
          <li className="latest-strip__item" key={item.id}>
            {item.href ? (
              <a
                href={item.href}
                onClick={(event) =>
                  handleEditorialLink(event, item.href!, onNavigate)
                }
              >
                <span className="latest-strip__kicker">{item.kicker}</span>
                <span className="latest-strip__title">{item.title}</span>
                {item.meta ? (
                  <span className="latest-strip__meta">{item.meta}</span>
                ) : null}
              </a>
            ) : (
              <div>
                <span className="latest-strip__kicker">{item.kicker}</span>
                <span className="latest-strip__title">{item.title}</span>
                {item.meta ? (
                  <span className="latest-strip__meta">{item.meta}</span>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export type { LatestStripItem } from "./types";
