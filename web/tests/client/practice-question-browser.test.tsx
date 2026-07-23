import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PracticeQuestionBrowser } from "../../src/client/components/PracticeQuestionBrowser";
import { FAVORITE_STORAGE_KEY } from "../../src/client/practice/favorites";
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

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: FrameRequestCallback): number => {
      callback(0);
      return 1;
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  window.localStorage.clear();
});

describe("PracticeQuestionBrowser", () => {
  it("shows a large truthful inventory and paginates 24 rows at a time", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    const totals = screen.getByLabelText("题库统计");
    expect(within(totals).getByText("122")).toBeInTheDocument();
    expect(within(totals).getByText("204")).toBeInTheDocument();
    expect(container.querySelectorAll(".practice-question-browser__list li")).toHaveLength(
      24,
    );

    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(screen.getByText("第 2 页，共 6 页")).toBeInTheDocument();
    expect(container.querySelectorAll(".practice-question-browser__list li")).toHaveLength(
      24,
    );
  });

  it("opens an official task at its reviewed PDF page", async () => {
    const user = userEvent.setup();
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    await user.click(
      screen.getAllByRole("button", {
        name: /打开练习：Official sample/u,
      })[0]!,
    );

    const frame = screen.getByTitle(/IELTS\.org 官方题目/u);
    expect(frame).toHaveAttribute(
      "src",
      "https://ielts.org/cdn/ielts-sample-tests/ielts-listening-sample-tasks-2023.pdf#page=3",
    );
    expect(screen.getByText("PDF 第 3 页")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Answer 1"), "learner response");
    await user.click(screen.getByRole("button", { name: "保存本次作答" }));
    expect(screen.getByRole("status")).toHaveTextContent("已保存");
    expect(
      window.localStorage.getItem("ielts-workbench.official-drafts.v1"),
    ).toContain("learner response");
  });

  it("publishes viewer selection changes so deep links do not become stale", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    const onViewerStateChange = vi.fn();
    const { container } = render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
        onSelectionChange={onSelectionChange}
        onViewerStateChange={onViewerStateChange}
      />,
    );

    const officialButton = screen.getAllByRole("button", {
      name: /打开练习：Official sample/u,
    })[0]!;
    await user.click(officialButton);

    expect(onSelectionChange).toHaveBeenLastCalledWith(
      expect.stringMatching(/^official:/u),
    );
    expect(onViewerStateChange).toHaveBeenLastCalledWith(true);
    expect(
      screen.queryByRole("heading", { name: "练习题库" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("搜索题目")).not.toBeInTheDocument();
    expect(
      container.querySelector(".practice-question-browser__list"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回题库" }));
    expect(onSelectionChange).toHaveBeenLastCalledWith(null);
    expect(
      screen.getByRole("heading", { name: "练习题库" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("搜索题目")).toBeInTheDocument();
    expect(
      container.querySelector(".practice-question-browser__list"),
    ).toBeInTheDocument();
    expect(onViewerStateChange).toHaveBeenLastCalledWith(false);
    expect(
      screen.getAllByRole("button", {
        name: /打开练习：Official sample/u,
      })[0],
    ).toHaveFocus();
  });

  it("avoids smooth viewer scrolling when reduced motion is requested", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    let scheduledFrame: FrameRequestCallback | undefined;
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
      writable: true,
    });
    vi.stubGlobal(
      "requestAnimationFrame",
      (callback: FrameRequestCallback): number => {
        scheduledFrame = callback;
        return 1;
      },
    );
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        media: "(prefers-reduced-motion: reduce)",
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    await user.click(
      screen.getAllByRole("button", {
        name: /打开练习：Official sample/u,
      })[0]!,
    );
    scheduledFrame?.(0);
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "start",
    });
  });

  it("reports an official draft storage failure instead of claiming success", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    await user.click(
      screen.getAllByRole("button", {
        name: /打开练习：Official sample/u,
      })[0]!,
    );
    await user.click(screen.getByRole("button", { name: "保存本次作答" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "保存失败，请检查浏览器存储设置。",
    );
    expect(screen.queryByText("已保存")).not.toBeInTheDocument();
  });

  it("searches a reviewed website page and preserves the source fallback", async () => {
    const user = userEvent.setup();
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("搜索题目"), "Roman Tunnels");
    const resultButton = screen.getByRole("button", {
      name: "打开练习：Roman Tunnels",
    });
    await user.click(resultButton);

    expect(screen.getByTitle("Roman Tunnels 原站练习")).toHaveAttribute(
      "src",
      "https://www.ielts-mentor.com/reading-sample/academic-reading/3663-roman-tunnels",
    );
    expect(screen.getByRole("link", { name: "打开原站" })).toHaveAttribute(
      "href",
      "https://www.ielts-mentor.com/reading-sample/academic-reading/3663-roman-tunnels",
    );
  });

  it("saves a practice item into the personal collection", async () => {
    const user = userEvent.setup();
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={vi.fn()}
      />,
    );

    const saveButton = screen.getByRole("button", {
      name: "收藏：Direct set 1",
    });
    await user.click(saveButton);

    expect(
      screen.getByRole("button", { name: "取消收藏：Direct set 1" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(FAVORITE_STORAGE_KEY)).toContain(
      "direct:direct-set-1",
    );
  });

  it("routes direct practice into the existing submit-and-check workflow", async () => {
    const user = userEvent.setup();
    const onOpenDirect = vi.fn();
    render(
      <PracticeQuestionBrowser
        directSets={directSets}
        catalogItems={catalog.items}
        catalogStatus="ready"
        onOpenDirect={onOpenDirect}
      />,
    );

    await user.selectOptions(screen.getByLabelText("来源"), "direct");
    const list = screen.getByRole("list");
    await user.click(
      within(list).getByRole("button", { name: "打开练习：Direct set 1" }),
    );

    expect(onOpenDirect).toHaveBeenCalledWith("direct-set-1");
  });
});
