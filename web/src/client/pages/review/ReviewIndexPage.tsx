import { type MouseEvent, useMemo } from "react";

import { navigate } from "../../app/router";
import {
  createReviewStore,
  type ReviewStore,
} from "../../review/review-store";
import {
  createVocabularyWorkspaceStore,
  listDueVocabularyCards,
  type VocabularyWorkspaceStore,
} from "../../vocabulary/workspace";
import { ReviewSectionNav } from "./ReviewSectionNav";

function openReview(event: MouseEvent<HTMLAnchorElement>): void {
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

export interface ReviewIndexPageProps {
  readonly now?: string;
  readonly reviewStore?: ReviewStore;
  readonly vocabularyStore?: VocabularyWorkspaceStore;
}

interface DueReviewEntry {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly href: "/review/mistakes" | "/review/vocabulary";
  readonly dueAt: string;
}

export function ReviewIndexPage({
  now = new Date().toISOString(),
  reviewStore,
  vocabularyStore,
}: ReviewIndexPageProps) {
  const due = useMemo(() => {
    const entries: DueReviewEntry[] = [];
    try {
      const mistakes = (reviewStore ?? createReviewStore())
        .listMistakes()
        .filter(
          (mistake) =>
            mistake.status === "scheduled" &&
            mistake.dueAt !== null &&
            Date.parse(mistake.dueAt) <= Date.parse(now),
        );
      entries.push(
        ...mistakes.map((mistake) => ({
          id: mistake.id,
          title: mistake.title,
          detail: `错题 · 第 ${mistake.source.questionNumber} 题`,
          href: "/review/mistakes" as const,
          dueAt: mistake.dueAt!,
        })),
      );
    } catch {
      // Keep an unreadable device-private store unchanged.
    }

    try {
      const workspace = (
        vocabularyStore ?? createVocabularyWorkspaceStore()
      ).load();
      entries.push(
        ...listDueVocabularyCards(workspace, now).map((card) => ({
          id: `card:${card.id}`,
          title: card.target,
          detail: card.kind === "word" ? "词汇" : "表达",
          href: "/review/vocabulary" as const,
          dueAt: card.due_at,
        })),
      );
    } catch {
      // Keep an unreadable device-private store unchanged.
    }

    return entries.sort((left, right) => {
      const dueDifference = Date.parse(left.dueAt) - Date.parse(right.dueAt);
      return dueDifference !== 0
        ? dueDifference
        : left.id.localeCompare(right.id);
    });
  }, [now, reviewStore, vocabularyStore]);

  return (
    <div className="page page--review-index">
      <header className="page-header">
        <div className="page-header__copy">
          <p className="eyebrow">REVIEW</p>
          <h1>复盘</h1>
        </div>
      </header>

      <ReviewSectionNav current="index" />

      <section className="review-entry-list" aria-label="本次到期复盘">
        <h2>本次到期</h2>
        {due.length === 0 ? (
          <p role="status">当前没有到期复盘</p>
        ) : (
          <ol>
            {due.map((item) => (
              <li key={item.id}>
                <a href={item.href} onClick={openReview}>
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </a>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
