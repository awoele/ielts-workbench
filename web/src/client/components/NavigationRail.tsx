import { useEffect, useRef, useState, type MouseEvent } from "react";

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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }

    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  const handleNavigate: NavigationHandler = (path) => {
    setMenuOpen(false);
    (onNavigate ?? navigate)(path);
  };

  return (
    <header className="navigation-rail site-masthead">
      <div className="site-masthead__primary">
        <div className="site-brand">
          <span className="site-brand__mark">IELTS</span>
          <span className="site-brand__name">workbench</span>
        </div>

        <nav
          aria-label="主导航"
          className="site-navigation"
          data-open={menuOpen ? "true" : "false"}
        >
          <ul className="site-navigation__list" id="primary-navigation-list">
            {APP_ROUTES.map((route) => (
              <li key={route.path}>
                <NavigationLink
                  className="site-navigation__link"
                  currentPath={currentPath}
                  onNavigate={handleNavigate}
                  route={route}
                />
              </li>
            ))}
          </ul>
        </nav>

        <button
          ref={menuButtonRef}
          className="site-masthead__menu"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation-list"
          aria-label={menuOpen ? "关闭导航" : "打开导航"}
          onClick={() => setMenuOpen((current) => !current)}
        >
          {menuOpen ? "关闭" : "菜单"}
        </button>
      </div>
    </header>
  );
}
