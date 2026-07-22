const SHELL_CACHE_PREFIX = "ielts-shell-";
const SHELL_CACHE_NAME = `${SHELL_CACHE_PREFIX}v1`;
const APP_ORIGIN = self.location.origin;
const ROOT_URL = new URL("/", APP_ORIGIN).href;
const INDEX_URL = new URL("/index.html", APP_ORIGIN).href;
const FIXED_SHELL_URLS = Object.freeze([
  new URL("/manifest.webmanifest", APP_ORIGIN).href,
  new URL("/icon.svg", APP_ORIGIN).href,
]);
const APP_ROUTE_PATHS = new Set([
  "/",
  "/library",
  "/progress",
  "/vocabulary",
  "/settings",
]);

function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function isSameOriginUrl(url) {
  return url.origin === APP_ORIGIN;
}

function isShellAssetUrl(url) {
  return (
    url.pathname === "/" ||
    url.pathname === "/index.html" ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/icon.svg" ||
    url.pathname.startsWith("/assets/")
  );
}

function isCacheableResponse(response) {
  if (!response.ok || response.type === "opaque" || !response.url) {
    return false;
  }

  try {
    const finalUrl = new URL(response.url);
    return isSameOriginUrl(finalUrl) && !isApiPath(finalUrl.pathname);
  } catch {
    return false;
  }
}

function discoverBuiltShellUrls(html) {
  const urls = new Set();
  const attributePattern = /\b(?:href|src)=["']([^"']+)["']/giu;

  for (const match of html.matchAll(attributePattern)) {
    try {
      const url = new URL(match[1], APP_ORIGIN);
      if (
        isSameOriginUrl(url) &&
        isShellAssetUrl(url) &&
        !isApiPath(url.pathname) &&
        url.pathname !== "/sw.js"
      ) {
        url.hash = "";
        urls.add(url.href);
      }
    } catch {
      // Ignore malformed document references instead of broadening cache scope.
    }
  }

  return urls;
}

async function fetchCacheableShellAsset(url) {
  const response = await fetch(url, {
    cache: "reload",
    credentials: "same-origin",
  });
  if (!isCacheableResponse(response)) {
    throw new Error(`Shell asset was not safely cacheable: ${url}`);
  }
  return response;
}

async function installShell() {
  const cache = await caches.open(SHELL_CACHE_NAME);
  const indexResponse = await fetchCacheableShellAsset(INDEX_URL);
  const html = await indexResponse.clone().text();
  const discoveredUrls = discoverBuiltShellUrls(html);
  const assetUrls = new Set([...FIXED_SHELL_URLS, ...discoveredUrls]);
  assetUrls.delete(INDEX_URL);
  assetUrls.delete(ROOT_URL);

  await cache.put(INDEX_URL, indexResponse.clone());
  await cache.put(ROOT_URL, indexResponse.clone());
  await Promise.all(
    [...assetUrls].map(async (url) => {
      const response = await fetchCacheableShellAsset(url);
      await cache.put(url, response);
    }),
  );
}

async function activateCurrentShell() {
  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames
      .filter(
        (cacheName) =>
          cacheName.startsWith(SHELL_CACHE_PREFIX) &&
          cacheName !== SHELL_CACHE_NAME,
      )
      .map((cacheName) => caches.delete(cacheName)),
  );
  await self.clients.claim();
}

async function handleNavigation(request, requestUrl) {
  const cache = await caches.open(SHELL_CACHE_NAME);

  try {
    const response = await fetch(request);
    if (
      APP_ROUTE_PATHS.has(requestUrl.pathname) &&
      isCacheableResponse(response)
    ) {
      await cache.put(INDEX_URL, response.clone());
    }
    return response;
  } catch (error) {
    const fallback = await cache.match(INDEX_URL);
    if (fallback !== undefined) {
      return fallback;
    }
    throw error;
  }
}

async function handleShellAsset(request) {
  const cache = await caches.open(SHELL_CACHE_NAME);
  const cached = await cache.match(request);
  if (cached !== undefined) {
    return cached;
  }

  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(installShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activateCurrentShell());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) {
    return;
  }

  const url = new URL(request.url);
  if (
    !isSameOriginUrl(url) ||
    isApiPath(url.pathname) ||
    url.pathname === "/sw.js"
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request, url));
    return;
  }

  if (isShellAssetUrl(url)) {
    event.respondWith(handleShellAsset(request));
  }
});
