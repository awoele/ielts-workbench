import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

import { afterEach, describe, expect, it, vi } from "vitest";

type ServiceWorkerListener = (event: Record<string, unknown>) => void;

function deferred<T>() {
  let resolvePromise!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: resolvePromise };
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function loadServiceWorker() {
  const listeners = new Map<string, ServiceWorkerListener>();
  const cache = {
    match: vi.fn(async () => undefined as unknown),
    put: vi.fn(async () => undefined),
  };
  const cacheStorage = {
    delete: vi.fn(async () => true),
    keys: vi.fn(async () => [
      "ielts-shell-v0",
      "ielts-shell-v1",
      "unrelated-application-cache",
    ]),
    open: vi.fn(async () => cache),
  };
  const fetchMock = vi.fn();
  const workerScope = {
    addEventListener(type: string, listener: ServiceWorkerListener) {
      listeners.set(type, listener);
    },
    clients: { claim: vi.fn(async () => undefined) },
    location: new URL("https://ielts.example/sw.js"),
  };
  const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");

  runInNewContext(source, {
    Headers,
    Promise,
    Request,
    Response,
    URL,
    caches: cacheStorage,
    fetch: fetchMock,
    self: workerScope,
  });

  return { cache, cacheStorage, fetchMock, listeners, workerScope };
}

function fetchEvent(request: {
  destination?: string;
  headers?: Headers;
  method?: string;
  mode?: string;
  url: string;
}) {
  let responsePromise: Promise<unknown> | undefined;
  const event = {
    request: {
      destination: request.destination ?? "",
      headers: request.headers ?? new Headers(),
      method: request.method ?? "GET",
      mode: request.mode ?? "cors",
      url: request.url,
    },
    respondWith: vi.fn((response: Promise<unknown> | unknown) => {
      responsePromise = Promise.resolve(response);
    }),
  };

  return { event, response: () => responsePromise };
}

function responseLike(
  url: string,
  type: "basic" | "opaque" = "basic",
  body = "",
): Record<string, unknown> {
  const response: Record<string, unknown> = {
    ok: true,
    status: 200,
    type,
    url,
  };
  response.clone = () => response;
  response.text = async () => body;
  return response;
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("service worker cache boundary", () => {
  it("installs a versioned shell from same-origin build assets only", async () => {
    const { cache, cacheStorage, fetchMock, listeners } = loadServiceWorker();
    fetchMock.mockImplementation(async (input: string) => {
      const url = String(input);
      if (url === "https://ielts.example/index.html") {
        return responseLike(
          url,
          "basic",
          [
            '<script src="/assets/application.abc123.js"></script>',
            '<link href="/assets/application.abc123.css" rel="stylesheet">',
            '<a href="/api/v1/auth/login">login</a>',
            '<script src="https://outside.example/tracker.js"></script>',
          ].join(""),
        );
      }
      return responseLike(url);
    });
    let installation: Promise<unknown> | undefined;

    listeners.get("install")!({
      waitUntil(value: Promise<unknown>) {
        installation = value;
      },
    });
    await installation;

    expect(cacheStorage.open).toHaveBeenCalledWith("ielts-shell-v1");
    const cachedKeys = cache.put.mock.calls.map(([key]) => String(key));
    expect(cachedKeys).toEqual(
      expect.arrayContaining([
        "https://ielts.example/",
        "https://ielts.example/index.html",
        "https://ielts.example/manifest.webmanifest",
        "https://ielts.example/icon.svg",
        "https://ielts.example/assets/application.abc123.js",
        "https://ielts.example/assets/application.abc123.css",
      ]),
    );
    expect(cachedKeys.some((key) => key.includes("/api/"))).toBe(false);
    expect(cachedKeys.some((key) => key.includes("outside.example"))).toBe(
      false,
    );
  });

  it("does not intercept API, login, cross-origin, or non-GET requests", () => {
    const { listeners } = loadServiceWorker();
    const onFetch = listeners.get("fetch");

    expect(onFetch).toBeTypeOf("function");
    for (const request of [
      { url: "https://ielts.example/api/v1/catalog" },
      {
        method: "POST",
        url: "https://ielts.example/api/v1/auth/login",
      },
      {
        destination: "audio",
        url: "https://cdn.ielts.org/official-sample.mp3",
      },
    ]) {
      const { event } = fetchEvent(request);
      onFetch!(event);
      expect(event.respondWith).not.toHaveBeenCalled();
    }
  });

  it("caches only a successful non-opaque same-origin shell response", async () => {
    const { cache, fetchMock, listeners } = loadServiceWorker();
    const onFetch = listeners.get("fetch")!;
    const shellResponse = responseLike(
      "https://ielts.example/assets/application.js",
    );
    fetchMock.mockResolvedValueOnce(shellResponse);
    const first = fetchEvent({
      destination: "script",
      url: "https://ielts.example/assets/application.js",
    });

    onFetch(first.event);
    await first.response();

    expect(cache.put).toHaveBeenCalledTimes(1);

    cache.put.mockClear();
    fetchMock.mockResolvedValueOnce(
      responseLike("https://ielts.example/assets/untrusted.js", "opaque"),
    );
    const opaque = fetchEvent({
      destination: "script",
      url: "https://ielts.example/assets/untrusted.js",
    });

    onFetch(opaque.event);
    await opaque.response();

    expect(cache.put).not.toHaveBeenCalled();
  });

  it("falls back to cached index.html for an offline navigation", async () => {
    const { cache, fetchMock, listeners } = loadServiceWorker();
    const offlineShell = responseLike("https://ielts.example/index.html");
    cache.match.mockResolvedValueOnce(offlineShell);
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    const navigation = fetchEvent({
      destination: "document",
      mode: "navigate",
      url: "https://ielts.example/library",
    });

    listeners.get("fetch")!(navigation.event);

    await expect(navigation.response()).resolves.toBe(offlineShell);
  });

  it("never stores a same-origin login navigation response", async () => {
    const { cache, fetchMock, listeners } = loadServiceWorker();
    fetchMock.mockResolvedValueOnce(
      responseLike("https://ielts.example/login"),
    );
    const loginNavigation = fetchEvent({
      destination: "document",
      mode: "navigate",
      url: "https://ielts.example/login",
    });

    listeners.get("fetch")!(loginNavigation.event);
    await loginNavigation.response();

    expect(cache.put).not.toHaveBeenCalled();
  });

  it("deletes only old IELTS shell caches during activation", async () => {
    const { cacheStorage, listeners, workerScope } = loadServiceWorker();
    let activation: Promise<unknown> | undefined;
    const event = {
      waitUntil(value: Promise<unknown>) {
        activation = value;
      },
    };

    listeners.get("activate")!(event);
    await activation;

    expect(cacheStorage.delete).toHaveBeenCalledTimes(1);
    expect(cacheStorage.delete).toHaveBeenCalledWith("ielts-shell-v0");
    expect(cacheStorage.delete).not.toHaveBeenCalledWith(
      "unrelated-application-cache",
    );
    expect(workerScope.clients.claim).toHaveBeenCalledOnce();
  });
});

describe("PWA registration", () => {
  it("does nothing outside production", async () => {
    vi.stubEnv("PROD", false);
    const register = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { register } });
    const { getPwaUpdateState, registerPwa } = await import(
      "../../src/client/pwa/register"
    );

    expect(registerPwa()).toBeUndefined();
    await flushPromises();

    expect(register).not.toHaveBeenCalled();
    expect(getPwaUpdateState()).toBe("idle");
  });

  it("registers without blocking and quietly publishes a waiting update", async () => {
    vi.stubEnv("PROD", true);
    const registrationReady = deferred<ServiceWorkerRegistration>();
    const registration = new EventTarget() as ServiceWorkerRegistration;
    Object.defineProperty(registration, "installing", { value: null });
    Object.defineProperty(registration, "waiting", {
      value: {},
      configurable: true,
    });
    const serviceWorker = {
      controller: {},
      register: vi.fn(() => registrationReady.promise),
    };
    vi.stubGlobal("navigator", { serviceWorker });
    const {
      getPwaUpdateState,
      registerPwa,
      subscribeToPwaUpdateState,
    } = await import("../../src/client/pwa/register");
    const listener = vi.fn();
    const unsubscribe = subscribeToPwaUpdateState(listener);

    expect(registerPwa()).toBeUndefined();
    expect(serviceWorker.register).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    expect(getPwaUpdateState()).toBe("idle");
    expect(listener).not.toHaveBeenCalled();

    registrationReady.resolve(registration);
    await flushPromises();

    expect(getPwaUpdateState()).toBe("update-ready");
    expect(listener).toHaveBeenCalledWith("update-ready");
    unsubscribe();
  });

  it("publishes update-ready when a controlled worker finishes installing", async () => {
    vi.stubEnv("PROD", true);
    const installing = new EventTarget() as ServiceWorker;
    Object.defineProperty(installing, "state", {
      value: "installing",
      writable: true,
    });
    const registration = new EventTarget() as ServiceWorkerRegistration;
    Object.defineProperty(registration, "installing", {
      value: installing,
      configurable: true,
    });
    Object.defineProperty(registration, "waiting", { value: null });
    const serviceWorker = {
      controller: {},
      register: vi.fn(async () => registration),
    };
    vi.stubGlobal("navigator", { serviceWorker });
    const { getPwaUpdateState, registerPwa } = await import(
      "../../src/client/pwa/register"
    );

    registerPwa();
    await flushPromises();
    expect(getPwaUpdateState()).toBe("idle");

    Object.defineProperty(installing, "state", { value: "installed" });
    installing.dispatchEvent(new Event("statechange"));

    expect(getPwaUpdateState()).toBe("update-ready");
  });
});
