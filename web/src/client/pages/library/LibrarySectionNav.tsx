import type { MouseEvent } from "react";

import { navigate } from "../../app/router";

export type LibrarySection = "saved" | "practice" | "editorial" | "sources";

const sections: ReadonlyArray<{
  readonly id: LibrarySection;
  readonly href: string;
  readonly label: string;
}> = [
  { id: "saved", href: "/library", label: "收藏" },
  { id: "practice", href: "/library/practice", label: "题库" },
  { id: "editorial", href: "/library/editorial", label: "外刊" },
  { id: "sources", href: "/library/sources", label: "来源" },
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

export function LibrarySectionNav({
  current,
}: {
  current: LibrarySection;
}) {
  return (
    <nav className="section-navigation library-channel-nav" aria-label="资料库分类">
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={section.href}
              aria-current={current === section.id ? "page" : undefined}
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
