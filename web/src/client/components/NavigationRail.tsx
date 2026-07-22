import { useState, type MouseEvent } from "react";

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

export const ROUTE_SECTIONS: Readonly<Record<AppPath, string>> = {
  "/": "01",
  "/practice": "02",
  "/library": "03",
  "/progress": "04",
  "/vocabulary": "05",
  "/settings": "06",
};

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
      data-section={ROUTE_SECTIONS[route.path]}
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
  const [menuOpen, setMenuOpen] = useState(false);

  const handleNavigate: NavigationHandler = (path) => {
    setMenuOpen(false);
    (onNavigate ?? navigate)(path);
  };

  return (
    <header className="navigation-rail site-masthead">
      <div className="site-masthead__utility" aria-hidden="true">
        <p>Academic IELTS · Private practice</p>
        <p>Records stay on this device</p>
      </div>

      <div className="site-masthead__primary">
        <div className="navigation-rail__brand navigation-brand">
          <span className="navigation-brand__mark">IELTS</span>
          <span className="navigation-brand__name">workbench</span>
        </div>

        <nav aria-label="Primary navigation" data-open={menuOpen ? "true" : "false"}>
          <ul className="navigation-rail__list" id="primary-navigation-list">
            {APP_ROUTES.map((route) => (
              <li key={route.path}>
                <NavigationLink
                  className="navigation-rail__link"
                  currentPath={currentPath}
                  onNavigate={handleNavigate}
                  route={route}
                />
              </li>
            ))}
          </ul>
        </nav>

        <p className="site-masthead__rubric" aria-hidden="true">
          Practice · Review
        </p>

        <button
          className="site-masthead__menu"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation-list"
          aria-label={menuOpen ? "关闭导航" : "打开导航"}
          onClick={() => setMenuOpen((current) => !current)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>
    </header>
  );
}
