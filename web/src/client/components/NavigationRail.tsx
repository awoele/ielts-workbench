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
  onNavigate: NavigationHandler;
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
  return (
    <a
      aria-current={
        currentRoute.primaryPath === route.path ? "page" : undefined
      }
      className="site-navigation__link"
      href={route.path}
      onClick={(event) => {
        if (event.defaultPrevented || !isUnmodifiedPrimaryClick(event)) {
          return;
        }
        event.preventDefault();
        onNavigate(route.path);
      }}
    >
      {route.label}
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
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const go: NavigationHandler = (to) => {
    setMenuOpen(false);
    (onNavigate ?? navigate)(to);
  };

  const internalClick =
    (to: string) => (event: MouseEvent<HTMLAnchorElement>): void => {
      if (event.defaultPrevented || !isUnmodifiedPrimaryClick(event)) {
        return;
      }
      event.preventDefault();
      go(to);
    };

  return (
    <header
      className="navigation-rail site-masthead"
      data-menu-open={menuOpen ? "true" : "false"}
    >
      <div className="site-masthead__brand-row">
        <div className="site-masthead__brand-inner">
          <a
            aria-label="IELTS workbench"
            className="site-brand"
            href="/"
            onClick={internalClick("/")}
          >
            <strong className="site-brand__mark">IELTS</strong>
            <span className="site-brand__name">Workbench</span>
          </a>

          <p className="site-masthead__tagline">
            Learn English with evidence
          </p>

          <div className="site-masthead__secondary">
            <a
              aria-label="搜索题库"
              className="site-masthead__utility site-masthead__search"
              href="/library/practice?focus=search"
              onClick={internalClick("/library/practice?focus=search")}
            >
              搜索
            </a>
            <a
              aria-current={currentRoute.id === "settings" ? "page" : undefined}
              className="site-masthead__settings"
              href="/settings"
              onClick={internalClick("/settings")}
            >
              设置
            </a>
            <a
              className="site-masthead__continue"
              href="/practice"
              onClick={internalClick("/practice")}
            >
              今日继续
            </a>
            <button
              ref={menuButtonRef}
              aria-controls="primary-navigation"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "关闭导航" : "打开导航"}
              className="site-masthead__menu"
              onClick={() => setMenuOpen((current) => !current)}
              type="button"
            >
              <span aria-hidden="true" className="site-masthead__menu-lines" />
            </button>
          </div>
        </div>
      </div>

      <div className="site-masthead__channel-row">
        <div className="site-masthead__channel-inner">
          <nav
            aria-label="主导航"
            className="site-navigation"
            data-open={menuOpen ? "true" : "false"}
            id="primary-navigation"
          >
            <ul className="site-navigation__list">
              {PRIMARY_NAV_ROUTES.map((route) => (
                <li key={route.path}>
                  <NavigationLink
                    currentRoute={currentRoute}
                    onNavigate={go}
                    route={route}
                  />
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
