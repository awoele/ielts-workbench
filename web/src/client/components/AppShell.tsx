import type { ReactNode } from "react";

import type { AppPath } from "../app/router";
import {
  NavigationRail,
  type NavigationHandler,
} from "./NavigationRail";

export interface AppShellProps {
  children: ReactNode;
  currentPath: AppPath;
  onNavigate?: NavigationHandler;
}

export function AppShell({
  children,
  currentPath,
  onNavigate,
}: AppShellProps) {
  return (
    <div className="app-shell app-shell--editorial">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <NavigationRail currentPath={currentPath} onNavigate={onNavigate} />
      <main className="document-stage" id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
