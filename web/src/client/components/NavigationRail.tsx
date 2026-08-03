import { useEffect, useRef, useState, type MouseEvent } from "react";

import {
  PRIMARY_NAV_ROUTES,
  navigate,
  type AppRoute,
  type PrimaryNavRoute,
} from "../app/router";

export type NavigationHandler = (to: string) => void;

export interface NavigationRailProps {
  currentRoute: AppRoute;
  onNavigate?: NavigationHandler;
}

interface NavigationLinkProps {
  currentRoute: AppRoute;
  onNavigate?: NavigationHandler;
  route: PrimaryNavRoute;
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

function NavigationLink({
  currentRoute,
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
      aria-current={
        currentRoute.primaryPath === route.path ? "page" : undefined
      }
      className="site-navigation__link"
      href={route.path}
      onClick={handleClick}
    >
      <span className="navigation-link__label">{route.label}</span>
    </a>
  );
}

export function NavigationRail({
  currentRoute,
  onNavigate,
}: NavigationRailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [currentRoute.pathname]);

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

  const handleNavigate: NavigationHandler = (to) => {
    setMenuOpen(false);
    (onNavigate ?? navigate)(to);
  };

  const handleSettingsClick = (
    event: MouseEvent<HTMLAnchorElement>,
  ): void => {
    if (event.defaultPrevented || !isUnmodifiedPrimaryClick(event)) {
      return;
    }

    event.preventDefault();
    handleNavigate("/settings");
  };

  return (
    <header className="navigation-rail site-masthead">
      <div className="site-masthead__primary">
        <a
          aria-label="IELTS workbench"
          className="site-brand"
          href="/"
          onClick={(event) => {
            if (
              event.defaultPrevented ||
              !isUnmodifiedPrimaryClick(event)
            ) {
              return;
            }
            event.preventDefault();
            handleNavigate("/");
          }}
        >
          <span className="site-brand__mark">IELTS</span>
          <span className="site-brand__name">workbench</span>
        </a>

        <nav
          aria-label="主导航"
          className="site-navigation"
          data-open={menuOpen ? "true" : "false"}
        >
          <ul className="site-navigation__list" id="primary-navigation-list">
            {PRIMARY_NAV_ROUTES.map((route) => (
              <li key={route.path}>
                <NavigationLink
                  currentRoute={currentRoute}
                  onNavigate={handleNavigate}
                  route={route}
                />
              </li>
            ))}
          </ul>
        </nav>

        <div className="site-masthead__secondary">
          <a
            aria-current={currentRoute.id === "settings" ? "page" : undefined}
            className="site-masthead__settings"
            href="/settings"
            onClick={handleSettingsClick}
          >
            设置
          </a>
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
      </div>
    </header>
  );
}
