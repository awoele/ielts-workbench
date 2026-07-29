import { type MouseEvent } from "react";

import { navigate } from "../../app/router";

export type ReviewSection = "index" | "mistakes" | "vocabulary" | "history";

const sections: ReadonlyArray<{
  id: ReviewSection;
  href: string;
  label: string;
}> = [
  { id: "index", href: "/review", label: "复盘首页" },
  { id: "mistakes", href: "/review/mistakes", label: "错题" },
  { id: "vocabulary", href: "/review/vocabulary", label: "词汇与表达" },
  { id: "history", href: "/review/history", label: "历史与教练" },
];

function handleRouteClick(event: MouseEvent<HTMLAnchorElement>): void {
  if (
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }

  event.preventDefault();
  navigate(event.currentTarget.pathname);
}

export function ReviewSectionNav({ current }: { current: ReviewSection }) {
  return (
    <nav className="review-section-nav" aria-label="复盘分区">
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a
              aria-current={current === section.id ? "page" : undefined}
              href={section.href}
              onClick={handleRouteClick}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
