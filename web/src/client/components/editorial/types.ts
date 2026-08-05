import type { MouseEvent } from "react";

import type { StudyPhoto } from "../../media/study-photos";

export type EditorialNavigateHandler = (href: string) => void;

export interface EditorialStory {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly summary?: string;
  readonly meta?: readonly string[];
  readonly photo: StudyPhoto;
  readonly href?: string;
  readonly actionLabel?: string;
}

export interface LatestStripItem {
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  readonly href?: string;
  readonly meta?: string;
}

export interface SignalStat {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
}

export function handleEditorialLink(
  event: MouseEvent<HTMLAnchorElement>,
  href: string,
  onNavigate?: EditorialNavigateHandler,
): void {
  if (
    onNavigate === undefined ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return;
  }

  event.preventDefault();
  onNavigate(href);
}
