import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import type { PracticeSetListResponse } from "../../src/shared/practice";
import { LibraryPage } from "../../src/client/pages/LibraryPage";
import { FoundationPage } from "../../src/client/pages/FoundationPage";
import { LibraryPracticePage } from "../../src/client/pages/library/LibraryPracticePage";
import { LibrarySourcesPage } from "../../src/client/pages/library/LibrarySourcesPage";
import { TodayPage } from "../../src/client/pages/TodayPage";
import { PracticeLanding } from "../../src/client/pages/practice/PracticeLanding";
import { practicePath } from "../../src/client/app/router";
import {
  FAVORITE_STORAGE_KEY,
  loadFavoriteIds,
} from "../../src/client/practice/favorites";
import { STUDY_RESOURCES } from "../../src/client/practice/resource-directory";
import { createQueueStore } from "../../src/client/study-loop/queue-store";
import { createStudySessionStore } from "../../src/client/study-loop/session-store";

const catalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/catalog.v1.json"), "utf8"),
) as CatalogResponse;
const officialItem = catalog.items.find(
  (item) => item.source_class === "official_sample",
);

if (!officialItem) {
  throw new Error("Expected at least one official catalog item.");
}

const practiceSets: PracticeSetListResponse = {
  schema_version: "practice-set-list.v1",
  sets: [
    {
      set_id: "reading-drill-one",
      revision: 1,
      slug: "reading-drill-one",
      title: "Reading drill one",
      description: "A focused reading drill.",
      exam_variant: "academic",
      skill: "reading",
      source_class: "synthetic",
      public_label: "ORIGINAL PRACTICE",
      duration_seconds: 1200,
      question_count: 12,
      task_types: ["multiple_choice"],
    },
  ],
};

function catalogResponse(): Response {
  return new Response(JSON.stringify(catalog), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function practiceResponse(): Response {
  return new Response(JSON.stringify(practiceSets), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "https://ielts.example");
      if (url.pathname === "/api/v1/practice/sets") {
        return practiceResponse();
      }
      if (url.pathname === "/api/v1/catalog") {
        return catalogResponse();
      }
      return new Response(null, { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("catalog pages", () => {
  it("opens as a saved-only library and keeps discovery in named channels", () => {
    render(<LibraryPage />);

    expect(screen.getByRole("heading", { name: "收藏" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "收藏" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "题库" })).toHaveAttribute(
      "href",
      "/library/practice",
    );
    expect(screen.queryByText("学习工具")).not.toBeInTheDocument();
    expect(screen.queryByText("我的收藏")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "还没有保存" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "浏览全部练习" })).toHaveAttribute(
      "href",
      "/library/practice",
    );
  });

  it("shows saved direct, official, and original-site practice", async () => {
    window.localStorage.setItem(
      FAVORITE_STORAGE_KEY,
      JSON.stringify([
        "direct:reading-drill-one",
        `official:${officialItem.exercise_id}`,
        "website:mentor-roman-tunnels",
      ]),
    );
    const { container } = render(<LibraryPage />);

    expect(await screen.findByText("已保存 3 项")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-item")).toHaveLength(3);
    expect(screen.getByText("Reading drill one")).toBeInTheDocument();
    expect(screen.getByText(officialItem.title)).toBeInTheDocument();
    expect(screen.getByText("Roman Tunnels")).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: "开始学习" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      practicePath("direct:reading-drill-one"),
      practicePath(`official:${officialItem.exercise_id}`),
      practicePath("website:mentor-roman-tunnels"),
    ]);
  });

  it("removes a saved item and immediately shows the empty state", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      FAVORITE_STORAGE_KEY,
      JSON.stringify(["website:mentor-roman-tunnels"]),
    );
    render(<LibraryPage />);

    await screen.findByText("Roman Tunnels");
    await user.click(
      screen.getByRole("button", { name: "取消保存：Roman Tunnels" }),
    );

    expect(
      await screen.findByRole("heading", { name: "还没有保存" }),
    ).toBeInTheDocument();
    expect(loadFavoriteIds()).toEqual([]);
  });

  it("counts available favorites and can remove only stale IDs", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      FAVORITE_STORAGE_KEY,
      JSON.stringify([
        "website:mentor-roman-tunnels",
        "official:no-longer-available",
      ]),
    );
    const { container } = render(<LibraryPage />);

    await screen.findByText("Roman Tunnels");
    expect(
      container.querySelector(".library-index__count"),
    ).toHaveTextContent("1项已保存");
    expect(
      screen.getByRole("heading", { name: "1 项收藏已失效" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移除失效内容" }));
    expect(loadFavoriteIds()).toEqual(["website:mentor-roman-tunnels"]);
  });

  it("keeps imported websites on the dedicated sources page", () => {
    const { container } = render(<LibrarySourcesPage />);

    expect(screen.getByRole("heading", { name: "来源" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "来源" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(
      18,
    );
    expect(
      screen.getAllByRole("link", { name: "打开网站" })[0],
    ).toHaveAttribute(
      "href",
      "https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test",
    );
    expect(screen.queryByText("学习工具")).not.toBeInTheDocument();
    expect(screen.queryByText("电影构图参考")).not.toBeInTheDocument();
  });

  it("offers a clear recovery action when source search has no matches", async () => {
    const user = userEvent.setup();
    const { container } = render(<LibrarySourcesPage />);

    const search = screen.getByRole("searchbox", { name: "搜索题源网站" });
    await user.type(search, "no-such-source");

    expect(screen.getByText("没有匹配网站")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "清除筛选" }));

    expect(search).toHaveValue("");
    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(18);
  });

  it("opens the practice catalog with a URL-provided skill filter", async () => {
    render(<LibraryPracticePage initialSkill="reading" />);

    expect(screen.getByRole("heading", { name: "题库" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "题库" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await screen.findByLabelText("科目")).toHaveValue("reading");
  });

  it("focuses the catalogue search when opened from the masthead search", async () => {
    render(<LibraryPracticePage initialSkill={null} focusSearch />);

    expect(await screen.findByRole("searchbox", { name: "搜索题目" })).toHaveFocus();
  });
});

describe("settings", () => {
  it("owns technical sources and keeps their provenance links isolated", () => {
    const { container } = render(<FoundationPage kind="settings" />);

    expect(screen.getByRole("heading", { name: "技术与来源" })).toBeVisible();
    expect(container.querySelectorAll(".technical-source-list > li")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "OpenIELTS-AI" })).toHaveAttribute(
      "href",
      "https://github.com/Shpaldik/OpenIELTS-AI",
    );
    expect(screen.getByRole("link", { name: "English Exam Coach" })).toBeVisible();
    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});

describe("local learning loop entry points", () => {
  it("renders the active local Session before cloud coach progress settles", async () => {
    const contentId = "direct:resume-reading";
    createStudySessionStore(
      window.localStorage,
      () => "2026-07-29T08:00:00.000Z",
    ).start({
      contentId,
      kind: "exercise",
      title: "Resume reading",
      href: practicePath(contentId),
    });
    createQueueStore(
      window.localStorage,
      () => "2026-07-29T08:01:00.000Z",
    ).enqueue("direct:reading-drill-one");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "https://ielts.example");
        if (url.pathname === "/api/v1/progress") {
          return new Promise<Response>(() => {});
        }
        if (url.pathname === "/api/v1/practice/sets") {
          return practiceResponse();
        }
        if (url.pathname === "/api/v1/catalog") {
          return catalogResponse();
        }
        return new Response(null, { status: 404 });
      }),
    );
    const onOpenPractice = vi.fn();
    const user = userEvent.setup();

    render(<TodayPage onOpenPractice={onOpenPractice} />);

    expect(
      screen.getByRole("heading", { name: "Resume reading" }),
    ).toBeInTheDocument();
    const resume = screen.getByRole("link", { name: "继续" });
    expect(resume).toHaveAttribute("href", practicePath(contentId));
    await user.click(resume);
    expect(onOpenPractice).toHaveBeenCalledWith(contentId);
  });

  it("shows the newest Session and first Queue item on Practice landing", async () => {
    const sessionContentId = "direct:resume-reading";
    createStudySessionStore(
      window.localStorage,
      () => "2026-07-29T08:00:00.000Z",
    ).start({
      contentId: sessionContentId,
      kind: "exercise",
      title: "Resume reading",
      href: practicePath(sessionContentId),
    });
    createQueueStore(
      window.localStorage,
      () => "2026-07-29T08:01:00.000Z",
    ).enqueue("direct:reading-drill-one");

    render(<PracticeLanding />);

    expect(document.querySelectorAll("[data-skill-card]")).toHaveLength(4);

    expect(screen.getByRole("link", { name: "继续：Resume reading" })).toHaveAttribute(
      "href",
      practicePath(sessionContentId),
    );
    expect(
      await screen.findByRole("link", { name: "开始：Reading drill one" }),
    ).toHaveAttribute("href", practicePath("direct:reading-drill-one"));
  });
});
