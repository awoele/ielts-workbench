import { APP_ROUTES, type AppPath } from "../app/router";
import {
  NavigationLink,
  type NavigationHandler,
} from "./NavigationRail";

export interface MobileNavigationProps {
  currentPath: AppPath;
  onNavigate?: NavigationHandler;
}

export function MobileNavigation({
  currentPath,
  onNavigate,
}: MobileNavigationProps) {
  return (
    <nav className="mobile-navigation" aria-label="Mobile navigation">
      <ul className="mobile-navigation__list">
        {APP_ROUTES.map((route) => (
          <li key={route.path}>
            <NavigationLink
              className="mobile-navigation__link"
              currentPath={currentPath}
              onNavigate={onNavigate}
              route={route}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}
