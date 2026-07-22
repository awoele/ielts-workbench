import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import { LibraryPage } from "../../src/client/pages/LibraryPage";
import { TodayPage } from "../../src/client/pages/TodayPage";

const catalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/catalog.v1.json"), "utf8"),
) as CatalogResponse;

function catalogResponse(): Response {
  return new Response(JSON.stringify(catalog), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => catalogResponse()));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("catalog pages", () => {
  it("renders the verified 33-item library and filters by skill", async () => {
    const user = userEvent.setup();
    const { container } = render(<LibraryPage />);

    expect(await screen.findByText("当前显示 33 项")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-item")).toHaveLength(33);

    await user.click(screen.getByRole("button", { name: "听力" }));

    expect(screen.getByText("当前显示 9 项")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-item")).toHaveLength(9);
  });

  it("keeps official sources external, explicit, and opener-safe", async () => {
    const { container } = render(<LibraryPage />);

    await screen.findByText("当前显示 33 项");
    const officialLinks = Array.from(
      container.querySelectorAll<HTMLAnchorElement>(".resource-links a"),
    );

    expect(officialLinks.length).toBeGreaterThanOrEqual(29);
    for (const link of officialLinks) {
      expect(link.href).toMatch(/^https:\/\/(?:cdn\.)?ielts\.org\//u);
      expect(link.target).toBe("_blank");
      expect(link.rel).toContain("noopener");
      expect(link.rel).toContain("noreferrer");
    }
  });

  it("uses a real synthetic diagnostic for Today and reports honest inventory", async () => {
    const openPractice = vi.fn();
    render(<TodayPage onOpenPractice={openPractice} />);

    expect(
      await screen.findByRole("heading", {
        name: "Shared gardens above the street (synthetic demo)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("33")).toBeInTheDocument();
    expect(screen.getByText("29")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "开始今日练习" }));
    await waitFor(() => expect(openPractice).toHaveBeenCalledOnce());
  });
});
