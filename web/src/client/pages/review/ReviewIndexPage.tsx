import { type MouseEvent } from "react";

import { navigate } from "../../app/router";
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

export function ReviewIndexPage() {
  return (
    <div className="page page--review-index">
      <header className="page-header">
        <div className="page-header__copy">
          <p className="eyebrow">REVIEW</p>
          <h1>复盘</h1>
        </div>
      </header>

      <ReviewSectionNav current="index" />

      <section className="review-entry-list" aria-label="可用复盘入口">
        <a href="/review/vocabulary" onClick={openReview}>
          <strong>词汇与表达</strong>
          <span>卡片复习与主动回忆</span>
        </a>
        <a href="/review/history" onClick={openReview}>
          <strong>历史与教练</strong>
          <span>作答证据与下一练</span>
        </a>
      </section>
    </div>
  );
}
