export type AppPath =
  | "/"
  | "/practice"
  | "/library"
  | "/progress"
  | "/vocabulary"
  | "/settings";

export interface AppRoute {
  path: AppPath;
  label: string;
}

export const APP_ROUTES: readonly AppRoute[] = Object.freeze([
  { path: "/", label: "Today" },
  { path: "/practice", label: "Practice" },
  { path: "/library", label: "Library" },
  { path: "/progress", label: "Progress" },
  { path: "/vocabulary", label: "Vocabulary" },
  { path: "/settings", label: "Settings" },
]);

const appPaths = new Set<string>(APP_ROUTES.map((route) => route.path));

function normalizePathname(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/u, 1)[0] ?? "";

  if (pathOnly === "/") {
    return pathOnly;
  }

  return pathOnly.replace(/\/+$/u, "");
}

export function resolveAppPath(pathname: string): AppPath {
  const normalized = normalizePathname(pathname);

  return appPaths.has(normalized) ? (normalized as AppPath) : "/library";
}

export function getCurrentPath(): AppPath {
  if (typeof window === "undefined") {
    return "/";
  }

  const currentPath = window.location.pathname;
  const resolvedPath = resolveAppPath(currentPath);

  if (currentPath !== resolvedPath) {
    window.history.replaceState(null, "", resolvedPath);
  }

  return resolvedPath;
}

export interface NavigateOptions {
  replace?: boolean;
}

export function navigate(
  path: AppPath | string,
  options: NavigateOptions = {},
): void {
  if (typeof window === "undefined") {
    return;
  }

  const resolvedPath = resolveAppPath(path);

  if (
    window.location.pathname === resolvedPath &&
    window.location.search === "" &&
    window.location.hash === ""
  ) {
    return;
  }

  if (options.replace === true) {
    window.history.replaceState(null, "", resolvedPath);
  } else {
    window.history.pushState(null, "", resolvedPath);
  }

  window.dispatchEvent(
    new PopStateEvent("popstate", { state: window.history.state }),
  );
}

export type NavigationListener = (path: AppPath) => void;

export function subscribeToNavigation(
  listener: NavigationListener,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handlePopState = (): void => {
    listener(getCurrentPath());
  };

  window.addEventListener("popstate", handlePopState);

  return () => {
    window.removeEventListener("popstate", handlePopState);
  };
}
