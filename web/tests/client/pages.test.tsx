import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import type { PracticeSetListResponse } from "../../src/shared/practice";
import { LibraryPage } from "../../src/client/pages/LibraryPage";
import { TodayPage } from "../../src/client/pages/TodayPage";
import {
  FAVORITE_STORAGE_KEY,
  loadFavoriteIds,
} from "../../src/client/practice/favorites";
import { LEARNING_TOOLS } from "../../src/client/practice/learning-tools";
import { STUDY_RESOURCES } from "../../src/client/practice/resource-directory";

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
  it("opens as a source library and keeps empty favorites clearly separated", async () => {
    const user = userEvent.setup();
    render(<LibraryPage />);

    expect(screen.getByRole("heading", { name: "资料库" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "题源网站" })).toBeInTheDocument();
    expect(screen.getByText(`${STUDY_RESOURCES.length} 个结果`)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /我的收藏/u }));

    expect(screen.getByRole("heading", { name: "我的收藏" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "还没有收藏" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "浏览全部练习" })).toHaveAttribute(
      "href",
      "/practice",
    );
  });

  it("shows saved direct, official, and original-site practice", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      FAVORITE_STORAGE_KEY,
      JSON.stringify([
        "direct:reading-drill-one",
        `official:${officialItem.exercise_id}`,
        "website:mentor-roman-tunnels",
      ]),
    );
    const { container } = render(<LibraryPage />);

    await user.click(screen.getByRole("tab", { name: /我的收藏/u }));
    expect(await screen.findByText("已收藏 3 项")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-item")).toHaveLength(3);
    expect(screen.getByText("Reading drill one")).toBeInTheDocument();
    expect(screen.getByText(officialItem.title)).toBeInTheDocument();
    expect(screen.getByText("Roman Tunnels")).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: "进入练习" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/practice?item=direct%3Areading-drill-one",
      `/practice?item=official%3A${encodeURIComponent(officialItem.exercise_id)}`,
      "/practice?item=website%3Amentor-roman-tunnels",
    ]);
  });

  it("cancels a favorite and immediately shows the empty state", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      FAVORITE_STORAGE_KEY,
      JSON.stringify(["website:mentor-roman-tunnels"]),
    );
    render(<LibraryPage />);

    await user.click(screen.getByRole("tab", { name: /我的收藏/u }));
    await screen.findByText("Roman Tunnels");
    await user.click(
      screen.getByRole("button", { name: "取消收藏：Roman Tunnels" }),
    );

    expect(
      await screen.findByRole("heading", { name: "还没有收藏" }),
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

    await user.click(screen.getByRole("tab", { name: /我的收藏/u }));
    await screen.findByText("Roman Tunnels");
    expect(
      container.querySelector(
        "#library-panel-favorites .library-panel__header p",
      ),
    ).toHaveTextContent("1 项");
    expect(
      screen.getByRole("heading", { name: "1 项收藏已失效" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移除失效收藏" }));
    expect(loadFavoriteIds()).toEqual(["website:mentor-roman-tunnels"]);
  });

  it("keeps imported websites and open-source tools visible in Library", async () => {
    const user = userEvent.setup();
    const { container } = render(<LibraryPage />);

    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(
      18,
    );
    expect(
      screen.getAllByRole("link", { name: "打开网站" })[0],
    ).toHaveAttribute(
      "href",
      "https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test",
    );

    await user.click(screen.getByRole("tab", { name: /学习工具/u }));

    expect(container.querySelectorAll(".library-tool-list > li")).toHaveLength(
      LEARNING_TOOLS.length,
    );
    expect(screen.getByText("OpenIELTS-AI")).toBeInTheDocument();
    expect(screen.getByText("English Exam Coach")).toBeInTheDocument();
    expect(screen.getByText("my-ielts")).toBeInTheDocument();
  });

  it("offers a clear recovery action when source search has no matches", async () => {
    const user = userEvent.setup();
    const { container } = render(<LibraryPage />);

    const search = screen.getByRole("searchbox", { name: "搜索题源网站" });
    await user.type(search, "no-such-source");

    expect(screen.getByText("没有匹配网站")).toBeInTheDocument();
    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "清除筛选" }));

    expect(search).toHaveValue("");
    expect(container.querySelectorAll(".library-source-list > li")).toHaveLength(18);
  });

  it("uses a real synthetic diagnostic for Today without duplicate inventory", async () => {
    const openPractice = vi.fn();
    render(<TodayPage onOpenPractice={openPractice} />);

    expect(
      await screen.findByRole("heading", {
        name: "Shared gardens above the street",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("33")).not.toBeInTheDocument();
    expect(screen.queryByText("29")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "开始今日练习" }));
    await waitFor(() => expect(openPractice).toHaveBeenCalledOnce());
  });
});
