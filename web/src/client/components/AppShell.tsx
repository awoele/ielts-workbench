import type { ReactNode } from "react";

import type { AppRoute } from "../app/router";
import {
  NavigationRail,
  type NavigationHandler,
} from "./NavigationRail";

export interface AppShellProps {
  children: ReactNode;
  currentRoute: AppRoute;
  onNavigate?: NavigationHandler;
}

export function AppShell({
  children,
  currentRoute,
  onNavigate,
}: AppShellProps) {
  const detailRoute = [
    "practice-content",
    "editorial-reader",
    "review-history-attempt",
    "settings",
  ].includes(currentRoute.id);

  return (
    <div
      className={`app-shell app-shell--editorial app-shell--${
        detailRoute ? "detail" : "index"
      }`}
      data-page-layout={detailRoute ? "detail" : "index"}
    >
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <NavigationRail currentRoute={currentRoute} onNavigate={onNavigate} />
      <main
        className={`document-stage document-stage--${
          detailRoute ? "detail" : "index"
        }`}
        id="main-content"
        tabIndex={-1}
      >
        <div className="document-stage__inner">{children}</div>
      </main>
    </div>
  );
}
