import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../../src/client/api/client";
import {
  SessionProvider,
  useSession,
} from "../../src/client/app/SessionProvider";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function Provider({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}

function SessionProbe() {
  const session = useSession();

  return (
    <section>
      <output data-testid="status">{session.status}</output>
      <output data-testid="expiry">{session.expiresAt ?? "none"}</output>
      <output data-testid="error">
        {session.error ?? "none"}
      </output>
      <button
        type="button"
        onClick={() => void session.login("one-time-access-phrase")}
      >
        登录
      </button>
      <button type="button" onClick={() => void session.logout()}>
        退出
      </button>
      <button type="button" onClick={() => void session.retry()}>
        重试
      </button>
    </section>
  );
}

function mockFetch(...responses: Array<Response | Error>): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn();

  for (const response of responses) {
    if (response instanceof Error) {
      fetchMock.mockRejectedValueOnce(response);
    } else {
      fetchMock.mockResolvedValueOnce(response);
    }
  }

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requestInitAt(
  fetchMock: ReturnType<typeof vi.fn>,
  index: number,
): RequestInit {
  const call = fetchMock.mock.calls[index] as [RequestInfo | URL, RequestInit];
  return call[1];
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api.request", () => {
  it("uses only a root-relative same-origin request with the stable defaults", async () => {
    const fetchMock = mockFetch(jsonResponse({ authenticated: false }));

    await expect(
      api.request<{ authenticated: false }>("/api/v1/auth/session"),
    ).resolves.toEqual({ authenticated: false });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/auth/session");
    const init = requestInitAt(fetchMock, 0);
    const headers = new Headers(init.headers);
    expect(init.credentials).toBe("same-origin");
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.has("Content-Type")).toBe(false);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("serializes one JSON body and adds Content-Type only for that body", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 204 }));

    await api.request<void>("/api/v1/auth/login", {
      method: "POST",
      body: { access_phrase: "single-use-value" },
    });

    const init = requestInitAt(fetchMock, 0);
    const headers = new Headers(init.headers);
    expect(init.body).toBe('{"access_phrase":"single-use-value"}');
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it.each([
    "https://evil.test/api/v1/auth/session",
    "//evil.test/api/v1/auth/session",
    "api/v1/auth/session",
    "/\\evil.test/api/v1/auth/session",
  ])("rejects a non-root-relative URL before fetch: %s", async (path) => {
    const fetchMock = mockFetch();

    await expect(api.request(path)).rejects.toMatchObject({
      code: "invalid_api_url",
      status: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("decodes a stable ApiError and invokes onUnauthorized once", async () => {
    const onUnauthorized = vi.fn();
    mockFetch(
      jsonResponse(
        {
          error: {
            code: "invalid_credentials",
            message: "Access phrase is invalid.",
          },
        },
        401,
      ),
    );

    const request = api.request("/api/v1/auth/login", {
      method: "POST",
      body: { access_phrase: "wrong" },
      onUnauthorized,
    });

    await expect(request).rejects.toEqual(
      expect.objectContaining({
        name: "ApiError",
        status: 401,
        code: "invalid_credentials",
        message: "Access phrase is invalid.",
      }),
    );
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("aborts once after 15 seconds with a cloud timeout error", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = api.request("/api/v1/auth/session");
    const expectation = expect(request).rejects.toMatchObject({
      code: "request_timeout",
      status: 0,
    });

    await vi.advanceTimersByTimeAsync(15_000);
    await expectation;
    expect(requestInitAt(fetchMock, 0).signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("SessionProvider", () => {
  it("checks the cloud session on mount and becomes anonymous", async () => {
    const fetchMock = mockFetch(jsonResponse({ authenticated: false }));

    render(<SessionProbe />, { wrapper: Provider });

    expect(screen.getByTestId("status").textContent).toBe("checking");
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/auth/session");
    expect(screen.getByTestId("expiry").textContent).toBe("none");
  });

  it("posts only the transient phrase and refetches an authenticated session", async () => {
    const expiresAt = "2026-07-29T08:00:00.000Z";
    const fetchMock = mockFetch(
      jsonResponse({ authenticated: false }),
      new Response(null, { status: 204 }),
      jsonResponse({ authenticated: true, expires_at: expiresAt }),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    await user.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("authenticated"),
    );
    expect(screen.getByTestId("expiry").textContent).toBe(expiresAt);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/v1/auth/session",
      "/api/v1/auth/login",
      "/api/v1/auth/session",
    ]);
    expect(requestInitAt(fetchMock, 1).body).toBe(
      '{"access_phrase":"one-time-access-phrase"}',
    );
    expect(screen.queryByText("one-time-access-phrase")).toBeNull();
  });

  it("shows a visible error when login succeeds but the session cookie is not established", async () => {
    mockFetch(
      jsonResponse({ authenticated: false }),
      new Response(null, { status: 204 }),
      jsonResponse({ authenticated: false }),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    await user.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() =>
      expect(screen.getByTestId("error").textContent).toContain(
        "安全会话未能建立",
      ),
    );
    expect(screen.getByTestId("status").textContent).toBe("anonymous");
  });

  it("does not silently swallow a 401 from the post-login session check", async () => {
    mockFetch(
      jsonResponse({ authenticated: false }),
      new Response(null, { status: 204 }),
      jsonResponse(
        { error: { code: "unauthorized", message: "Session unavailable." } },
        401,
      ),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    await user.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() =>
      expect(screen.getByTestId("error").textContent).toContain(
        "安全会话未能建立",
      ),
    );
    expect(screen.getByTestId("status").textContent).toBe("anonymous");
  });

  it("shows a generic login error, then allows an immediate correct retry", async () => {
    const fetchMock = mockFetch(
      jsonResponse({ authenticated: false }),
      jsonResponse(
        {
          error: {
            code: "invalid_credentials",
            message: "Access phrase is invalid.",
          },
        },
        401,
      ),
      new Response(null, { status: 204 }),
      jsonResponse({
        authenticated: true,
        expires_at: "2026-07-29T08:00:00.000Z",
      }),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );

    await user.click(screen.getByRole("button", { name: "登录" }));
    await waitFor(() =>
      expect(screen.getByTestId("error").textContent).toContain(
        "Access phrase is invalid.",
      ),
    );
    expect(screen.getByTestId("status").textContent).toBe("anonymous");

    await user.click(screen.getByRole("button", { name: "登录" }));
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("authenticated"),
    );
    expect(screen.getByTestId("error").textContent).toBe("none");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("logs out without retaining a cookie or token in client state", async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        authenticated: true,
        expires_at: "2026-07-29T08:00:00.000Z",
      }),
      new Response(null, { status: 204 }),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("authenticated"),
    );
    await user.click(screen.getByRole("button", { name: "退出" }));

    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/v1/auth/logout");
    expect(requestInitAt(fetchMock, 1).body).toBeUndefined();
    expect(screen.getByTestId("expiry").textContent).toBe("none");
  });

  it("fails closed on an offline check and recovers through retry", async () => {
    mockFetch(
      new TypeError("offline"),
      jsonResponse({ authenticated: false }),
    );
    const user = userEvent.setup();

    render(<SessionProbe />, { wrapper: Provider });
    await waitFor(() =>
      expect(screen.getByTestId("error").textContent).toContain(
        "暂时无法连接云端",
      ),
    );
    expect(screen.getByTestId("status").textContent).toBe("checking");

    await user.click(screen.getByRole("button", { name: "重试" }));
    await waitFor(() =>
      expect(screen.getByTestId("status").textContent).toBe("anonymous"),
    );
    expect(screen.getByTestId("error").textContent).toBe("none");
  });

  it("throws a clear error when useSession is outside its provider", () => {
    function InvalidConsumer() {
      useSession();
      return null;
    }

    expect(() => render(<InvalidConsumer />)).toThrow(
      "useSession must be used within SessionProvider",
    );
  });
});
