import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { practicePath } from "../../src/client/app/router";
import { LibraryPracticeBrowser } from "../../src/client/components/LibraryPracticeBrowser";
import { FAVORITE_STORAGE_KEY } from "../../src/client/practice/favorites";
import { LIVE_PRACTICE_ITEMS } from "../../src/client/practice/live-practice-items";
import { buildPracticeIndex } from "../../src/client/practice/question-index";
import type { CatalogResponse } from "../../src/shared/catalog";
import type { PracticeSetSummary } from "../../src/shared/practice";

const catalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/catalog.v1.json"), "utf8"),
) as CatalogResponse;

const directSets: PracticeSetSummary[] = Array.from(
  { length: 8 },
  (_, index) => ({
    set_id: `direct-set-${index + 1}`,
    revision: 1,
    slug: `direct-set-${index + 1}`,
    title: `Direct set ${index + 1}`,
    description: "Original practice.",
    exam_variant: "academic",
    skill: "reading",
    source_class: "synthetic",
    public_label: "ORIGINAL PRACTICE",
    duration_seconds: 1_200,
    question_count: 12,
    task_types: ["multiple_choice"],
  }),
);

const items = buildPracticeIndex(directSets, catalog.items, LIVE_PRACTICE_ITEMS);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("LibraryPracticeBrowser", () => {
  it("shows truthful counts and paginates 24 rows without opening an inline viewer", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <LibraryPracticeBrowser
        items={items}
        status="ready"
        initialSkill="all"
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText(`${items.length} 项练习`)).toBeInTheDocument();
    expect(container.querySelectorAll(".practice-question-browser__list > li")).toHaveLength(
      24,
    );
    expect(
      container.querySelectorAll(".practice-question-browser__card img"),
    ).toHaveLength(24);
    const firstPageSources = Array.from(
      container.querySelectorAll<HTMLImageElement>(
        ".practice-question-browser__card img",
      ),
      (image) => image.getAttribute("src"),
    );
    expect(new Set(firstPageSources).size).toBe(24);
    expect(
      container.querySelectorAll('[data-media-placeholder="true"]'),
    ).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /打开练习/u })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getByText(/第 2 页，共/u)).toBeInTheDocument();
    const secondPageSources = Array.from(
      container.querySelectorAll<HTMLImageElement>(
        ".practice-question-browser__card img",
      ),
      (image) => image.getAttribute("src"),
    );
    expect(new Set(secondPageSources).size).toBe(secondPageSources.length);
  });

  it("starts every content kind through its exact practice route", async () => {
    const user = userEvent.setup();
    render(
      <LibraryPracticeBrowser
        items={items}
        status="ready"
        initialSkill="all"
        onRetry={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("搜索题目"), "Roman Tunnels");
    expect(
      screen.getByRole("link", { name: "开始学习：Roman Tunnels" }),
    ).toHaveAttribute(
      "href",
      practicePath("website:mentor-roman-tunnels"),
    );
    expect(screen.queryByTitle("Roman Tunnels 原站练习")).not.toBeInTheDocument();
  });

  it("uses the existing local collection with saved-language controls", async () => {
    const user = userEvent.setup();
    render(
      <LibraryPracticeBrowser
        items={items}
        status="ready"
        initialSkill="reading"
        onRetry={vi.fn()}
      />,
    );

    const saveButton = screen.getByRole("button", {
      name: "保存：Direct set 1",
    });
    await user.click(saveButton);

    expect(
      screen.getByRole("button", { name: "取消保存：Direct set 1" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(FAVORITE_STORAGE_KEY)).toContain(
      "direct:direct-set-1",
    );
  });

  it("honors an initial skill and combines it with source filtering", async () => {
    const user = userEvent.setup();
    render(
      <LibraryPracticeBrowser
        items={items}
        status="ready"
        initialSkill="reading"
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("科目")).toHaveValue("reading");
    await user.selectOptions(screen.getByLabelText("来源"), "direct");
    const list = screen.getByRole("list", { name: "练习列表" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(directSets.length);
  });

  it("keeps partial results usable and offers retry when nothing loads", async () => {
    const retry = vi.fn();
    const { rerender } = render(
      <LibraryPracticeBrowser
        items={items}
        status="partial"
        initialSkill="all"
        onRetry={retry}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("部分来源暂未载入");
    expect(screen.getByRole("list", { name: "练习列表" })).toBeVisible();

    rerender(
      <LibraryPracticeBrowser
        items={[]}
        status="error"
        initialSkill="all"
        onRetry={retry}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
