export type PrimaryPath = "/" | "/practice" | "/review" | "/library";

export type AppRouteId =
  | "today"
  | "practice-landing"
  | "practice-content"
  | "review-index"
  | "review-mistakes"
  | "review-vocabulary"
  | "review-history"
  | "review-history-attempt"
  | "library-saved"
  | "library-practice"
  | "library-editorial"
  | "editorial-reader"
  | "library-sources"
  | "settings"
  | "not-found";

export interface AppRoute {
  readonly id: AppRouteId;
  readonly pathname: string;
  readonly primaryPath: PrimaryPath | null;
  readonly params: Readonly<{
    contentId?: string;
    attemptId?: string;
    articleSlug?: string;
  }>;
  readonly searchParams: URLSearchParams;
}

export interface RouteResolution {
  readonly route: AppRoute;
  readonly redirectTo: string | null;
}

export interface PrimaryNavRoute {
  readonly path: PrimaryPath;
  readonly label: "今日" | "练习" | "复盘" | "资料库";
}

export const PRIMARY_NAV_ROUTES: readonly PrimaryNavRoute[] = Object.freeze([
  { path: "/", label: "今日" },
  { path: "/practice", label: "练习" },
  { path: "/review", label: "复盘" },
  { path: "/library", label: "资料库" },
]);

const routeDefinitions: ReadonlyArray<{
  id: Exclude<
    AppRouteId,
    | "practice-content"
    | "review-history-attempt"
    | "editorial-reader"
    | "not-found"
  >;
  pathname: string;
  primaryPath: PrimaryPath | null;
}> = [
  { id: "today", pathname: "/", primaryPath: "/" },
  {
    id: "practice-landing",
    pathname: "/practice",
    primaryPath: "/practice",
  },
  { id: "review-index", pathname: "/review", primaryPath: "/review" },
  {
    id: "review-mistakes",
    pathname: "/review/mistakes",
    primaryPath: "/review",
  },
  {
    id: "review-vocabulary",
    pathname: "/review/vocabulary",
    primaryPath: "/review",
  },
  {
    id: "review-history",
    pathname: "/review/history",
    primaryPath: "/review",
  },
  { id: "library-saved", pathname: "/library", primaryPath: "/library" },
  {
    id: "library-practice",
    pathname: "/library/practice",
    primaryPath: "/library",
  },
  {
    id: "library-editorial",
    pathname: "/library/editorial",
    primaryPath: "/library",
  },
  {
    id: "library-sources",
    pathname: "/library/sources",
    primaryPath: "/library",
  },
  { id: "settings", pathname: "/settings", primaryPath: null },
];

const routeByPath = new Map(
  routeDefinitions.map((definition) => [definition.pathname, definition]),
);

function normalizePathname(pathname: string): string {
  const withLeadingSlash = pathname.startsWith("/")
    ? pathname
    : `/${pathname}`;

  if (withLeadingSlash === "/") {
    return withLeadingSlash;
  }

  return withLeadingSlash.replace(/\/+$/u, "");
}

function parseInput(input: string): URL {
  return new URL(input, "https://ielts-workbench.local");
}

function suffix(url: URL): string {
  return `${url.search}${url.hash}`;
}

function routeFromDefinition(
  definition: (typeof routeDefinitions)[number],
  searchParams: URLSearchParams,
): AppRoute {
  return {
    id: definition.id,
    pathname: definition.pathname,
    primaryPath: definition.primaryPath,
    params: {},
    searchParams,
  };
}

export function practicePath(contentId: string): string {
  return `/practice/${encodeURIComponent(contentId)}`;
}

export function attemptReviewPath(attemptId: string): string {
  return `/review/history/${encodeURIComponent(attemptId)}`;
}

export function editorialArticlePath(articleSlug: string): string {
  return `/library/editorial/${encodeURIComponent(articleSlug)}`;
}

export function resolveAppRoute(input: string): RouteResolution {
  const url = parseInput(input);
  const pathname = normalizePathname(url.pathname);
  const searchParams = new URLSearchParams(url.searchParams);

  if (pathname === "/vocabulary") {
    return {
      route: routeFromDefinition(
        routeByPath.get("/review/vocabulary")!,
        searchParams,
      ),
      redirectTo: `/review/vocabulary${suffix(url)}`,
    };
  }

  if (pathname === "/progress") {
    return {
      route: routeFromDefinition(
        routeByPath.get("/review/history")!,
        searchParams,
      ),
      redirectTo: `/review/history${suffix(url)}`,
    };
  }

  if (pathname === "/practice") {
    const legacyItem = url.searchParams.get("item")?.trim();
    if (legacyItem) {
      const redirectTo = practicePath(legacyItem);
      return {
        route: {
          id: "practice-content",
          pathname: redirectTo,
          primaryPath: "/practice",
          params: { contentId: legacyItem },
          searchParams: new URLSearchParams(),
        },
        redirectTo,
      };
    }
  }

  const exact = routeByPath.get(pathname);
  if (exact !== undefined) {
    const canonical = routeFromDefinition(exact, searchParams);
    const canonicalLocation = `${canonical.pathname}${suffix(url)}`;
    const inputLocation = `${url.pathname}${suffix(url)}`;
    return {
      route: canonical,
      redirectTo:
        canonicalLocation === inputLocation ? null : canonicalLocation,
    };
  }

  const practiceMatch = /^\/practice\/([^/]+)$/u.exec(pathname);
  if (practiceMatch !== null) {
    try {
      const contentId = decodeURIComponent(practiceMatch[1]);
      if (contentId.trim().length > 0) {
        const canonicalPath = practicePath(contentId);
        return {
          route: {
            id: "practice-content",
            pathname: canonicalPath,
            primaryPath: "/practice",
            params: { contentId },
            searchParams,
          },
          redirectTo:
            canonicalPath === pathname
              ? null
              : `${canonicalPath}${suffix(url)}`,
        };
      }
    } catch {
      // Invalid URI components are handled as not found below.
    }
  }

  const editorialMatch = /^\/library\/editorial\/([^/]+)$/u.exec(pathname);
  if (editorialMatch !== null) {
    try {
      const articleSlug = decodeURIComponent(editorialMatch[1]);
      if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(articleSlug)) {
        const canonicalPath = editorialArticlePath(articleSlug);
        return {
          route: {
            id: "editorial-reader",
            pathname: canonicalPath,
            primaryPath: "/library",
            params: { articleSlug },
            searchParams,
          },
          redirectTo:
            canonicalPath === pathname
              ? null
              : `${canonicalPath}${suffix(url)}`,
        };
      }
    } catch {
      // Invalid URI components are handled as not found below.
    }
  }

  const attemptMatch = /^\/review\/history\/([^/]+)$/u.exec(pathname);
  if (attemptMatch !== null) {
    try {
      const attemptId = decodeURIComponent(attemptMatch[1]);
      if (attemptId.trim().length > 0) {
        const canonicalPath = attemptReviewPath(attemptId);
        return {
          route: {
            id: "review-history-attempt",
            pathname: canonicalPath,
            primaryPath: "/review",
            params: { attemptId },
            searchParams,
          },
          redirectTo:
            canonicalPath === pathname
              ? null
              : `${canonicalPath}${suffix(url)}`,
        };
      }
    } catch {
      // Invalid URI components are handled as not found below.
    }
  }

  return {
    route: {
      id: "not-found",
      pathname,
      primaryPath: null,
      params: {},
      searchParams,
    },
    redirectTo: null,
  };
}

export function getCurrentRoute(): AppRoute {
  if (typeof window === "undefined") {
    return resolveAppRoute("/").route;
  }

  const resolution = resolveAppRoute(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );

  if (resolution.redirectTo !== null) {
    window.history.replaceState(null, "", resolution.redirectTo);
  }

  return resolution.route;
}

export interface NavigateOptions {
  readonly replace?: boolean;
}

export function navigate(
  to: string,
  options: NavigateOptions = {},
): void {
  if (typeof window === "undefined") {
    return;
  }

  const target = parseInput(to);
  const resolution = resolveAppRoute(to);
  const destination =
    resolution.redirectTo ??
    `${resolution.route.pathname}${target.search}${target.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  if (current === destination) {
    return;
  }

  if (options.replace === true) {
    window.history.replaceState(null, "", destination);
  } else {
    window.history.pushState(null, "", destination);
  }

  window.dispatchEvent(
    new PopStateEvent("popstate", { state: window.history.state }),
  );
}

export type NavigationListener = (route: AppRoute) => void;

export function subscribeToNavigation(
  listener: NavigationListener,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handlePopState = (): void => {
    listener(getCurrentRoute());
  };

  window.addEventListener("popstate", handlePopState);

  return () => {
    window.removeEventListener("popstate", handlePopState);
  };
}
