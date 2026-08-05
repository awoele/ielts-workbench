import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../../src/client/App";

const catalogBody = readFileSync(
  resolve(process.cwd(), "content/catalog.v1.json"),
  "utf8",
);
const practiceListBody = JSON.stringify({
  schema_version: "practice-set-list.v1",
  sets: [
    {
      set_id: "original-reading-pocket-wetlands-v1",
      revision: 1,
      slug: "original-reading-pocket-wetlands-v1",
      title: "Pocket wetlands above the city",
      description: "A focused reading diagnostic.",
      exam_variant: "academic",
      skill: "reading",
      source_class: "synthetic",
      public_label: "ORIGINAL PRACTICE",
      duration_seconds: 1200,
      question_count: 12,
      task_types: ["true_false_not_given"],
    },
  ],
});

function jsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("application structure", () => {
  it("renders a focused, labeled login page before any learner surface", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(JSON.stringify({ authenticated: false })),
      ),
    );

    const { container } = render(<App />);

    expect(await screen.findByLabelText("访问口令")).toBeInTheDocument();
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "跳到主要内容" })).toHaveAttribute(
      "href",
      "#main-content",
    );
    const loginPhoto = container.querySelector<HTMLImageElement>(
      ".login-page__media img",
    );
    expect(loginPhoto).not.toBeNull();
    expect(loginPhoto?.getAttribute("alt")?.trim().length).toBeGreaterThan(0);
    expect(loginPhoto).toHaveAttribute("loading", "eager");
    expect(screen.queryByText("资料库")).not.toBeInTheDocument();
  });

  it("keeps one main landmark, unique ids, and explicit current navigation", async () => {
    window.history.replaceState(null, "", "/library");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input);
        if (path === "/api/v1/auth/session") {
          return jsonResponse(
            JSON.stringify({
              authenticated: true,
              expires_at: "2026-07-29T12:00:00.000Z",
            }),
          );
        }
        if (path === "/api/v1/catalog") {
          return jsonResponse(catalogBody);
        }
        if (path === "/api/v1/practice/sets") {
          return jsonResponse(practiceListBody);
        }
        return jsonResponse(
          JSON.stringify({ error: { code: "not_found", message: "Missing" } }),
          404,
        );
      }),
    );

    const { container } = render(<App />);

    expect(
      await screen.findByRole("heading", {
        name: "收藏",
      }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(
      within(screen.getByRole("navigation", { name: "主导航" }))
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page"),
    ).toHaveLength(1);

    const ids = Array.from(container.querySelectorAll<HTMLElement>("[id]"))
      .map((element) => element.id)
      .filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);

    for (const link of container.querySelectorAll<HTMLAnchorElement>("nav a")) {
      expect(link.textContent?.trim().length).toBeGreaterThan(0);
    }
  });

  it("moves focus and resets the reading position after client navigation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input);
        if (path === "/api/v1/auth/session") {
          return jsonResponse(
            JSON.stringify({
              authenticated: true,
              expires_at: "2026-07-29T12:00:00.000Z",
            }),
          );
        }
        if (path === "/api/v1/practice/sets") {
          return jsonResponse(practiceListBody);
        }
        return jsonResponse(catalogBody);
      }),
    );
    const user = userEvent.setup();
    const { container } = render(<App />);

    await screen.findByRole("heading", {
      name: "Pocket wetlands above the city",
    });
    const main = container.querySelector<HTMLElement>("#main-content");
    expect(main).not.toBeNull();
    if (main === null) {
      return;
    }
    main.scrollTop = 480;

    await user.click(screen.getAllByRole("link", { name: "资料库" })[0]!);
    await screen.findByRole("heading", {
      name: "收藏",
    });

    await waitFor(() => {
      expect(main.scrollTop).toBe(0);
      expect(document.activeElement).toBe(main);
    });
  });

  it("shows a retryable error when secure logout fails", async () => {
    window.history.replaceState(null, "", "/settings");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/v1/auth/session") {
          return jsonResponse(
            JSON.stringify({
              authenticated: true,
              expires_at: "2026-07-29T12:00:00.000Z",
            }),
          );
        }
        if (String(input) === "/api/v1/auth/logout") {
          return jsonResponse(
            JSON.stringify({
              error: {
                code: "service_unavailable",
                message: "暂时无法安全退出，请重试。",
              },
            }),
            503,
          );
        }
        return jsonResponse(catalogBody);
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "安全退出" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法安全退出，请重试。",
    );
    expect(
      screen.getByRole("button", { name: "重新尝试安全退出" }),
    ).toBeInTheDocument();
  });

  it("keeps an unknown address visible and offers a clear return to Today", async () => {
    window.history.replaceState(null, "", "/missing-study-page");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/v1/auth/session") {
          return jsonResponse(
            JSON.stringify({
              authenticated: true,
              expires_at: "2026-07-29T12:00:00.000Z",
            }),
          );
        }
        return jsonResponse(
          JSON.stringify({ error: { code: "not_found", message: "Missing" } }),
          404,
        );
      }),
    );

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "页面不存在" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/missing-study-page");
    expect(screen.getByRole("link", { name: "返回今日" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("keeps every Review workspace under one labeled subnavigation", async () => {
    window.history.replaceState(null, "", "/review/vocabulary");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/v1/auth/session") {
          return jsonResponse(
            JSON.stringify({
              authenticated: true,
              expires_at: "2026-07-29T12:00:00.000Z",
            }),
          );
        }
        return jsonResponse(
          JSON.stringify({ error: { code: "not_found", message: "Missing" } }),
          404,
        );
      }),
    );

    const { container } = render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "词汇" }),
    ).toBeVisible();
    const reviewNavigation = screen.getByRole("navigation", {
      name: "复盘分区",
    });
    expect(within(reviewNavigation).getAllByRole("link")).toHaveLength(4);
    expect(
      within(reviewNavigation).getByRole("link", { name: "词汇与表达" }),
    ).toHaveAttribute("aria-current", "page");
    expect(container.querySelectorAll("main h1")).toHaveLength(1);
  });
});
