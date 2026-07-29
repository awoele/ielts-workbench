import { type MouseEvent } from "react";

import { navigate } from "../app/router";

export function NotFoundPage() {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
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
    navigate("/");
  };

  return (
    <div className="page page--not-found">
      <header className="page-header">
        <div className="page-header__copy">
          <p className="eyebrow">404</p>
          <h1>页面不存在</h1>
          <p>这个链接没有对应的学习内容。</p>
        </div>
      </header>
      <section className="page-section">
        <a
          className="button button--primary"
          href="/"
          onClick={handleClick}
        >
          返回今日
        </a>
      </section>
    </div>
  );
}
