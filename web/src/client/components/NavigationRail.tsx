import type { MouseEvent } from "react";

import {
  APP_ROUTES,
  navigate,
  type AppPath,
  type AppRoute,
} from "../app/router";

export type NavigationHandler = (path: AppPath) => void;

export interface NavigationRailProps {
  currentPath: AppPath;
  onNavigate?: NavigationHandler;
}

interface NavigationLinkProps {
  className?: string;
  currentPath: AppPath;
  onNavigate?: NavigationHandler;
  route: AppRoute;
}

function isUnmodifiedPrimaryClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

export function NavigationLink({
  className,
  currentPath,
  onNavigate,
  route,
}: NavigationLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (event.defaultPrevented || !isUnmodifiedPrimaryClick(event)) {
      return;
    }

    event.preventDefault();
    (onNavigate ?? navigate)(route.path);
  };

  return (
    <a
      aria-current={currentPath === route.path ? "page" : undefined}
      className={className}
      href={route.path}
      onClick={handleClick}
    >
      <span className="navigation-link__label">{route.label}</span>
    </a>
  );
}

export function NavigationRail({
  currentPath,
  onNavigate,
}: NavigationRailProps) {
  return (
    <aside className="navigation-rail">
      <div className="navigation-rail__brand navigation-brand">
        <span className="navigation-brand__mark" aria-hidden="true">
          IW
        </span>
        <span>IELTS Workbench</span>
      </div>

      <nav aria-label="Primary navigation">
        <ul className="navigation-rail__list">
          {APP_ROUTES.map((route) => (
            <li key={route.path}>
              <NavigationLink
                className="navigation-rail__link"
                currentPath={currentPath}
                onNavigate={onNavigate}
                route={route}
              />
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
