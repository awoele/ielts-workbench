import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import type { PracticeSetListResponse } from "../../src/shared/practice";
import {
  PREFERRED_TODAY_SET_ID,
  TodayPage,
} from "../../src/client/pages/TodayPage";

const sets: PracticeSetListResponse = {
  schema_version: "practice-set-list.v1",
  sets: [
    {
      set_id: "fallback-reading",
      revision: 1,
      slug: "fallback-reading",
      title: "Fallback reading",
      description: "Fallback practice.",
      exam_variant: "academic",
      skill: "reading",
      source_class: "synthetic",
      public_label: "ORIGINAL PRACTICE",
      duration_seconds: 600,
      question_count: 4,
      task_types: ["multiple_choice"],
    },
    {
      set_id: PREFERRED_TODAY_SET_ID,
      revision: 1,
      slug: PREFERRED_TODAY_SET_ID,
      title: "Pocket wetlands above the city",
      description: "Preferred practice.",
      exam_variant: "academic",
      skill: "reading",
      source_class: "synthetic",
      public_label: "ORIGINAL PRACTICE",
      duration_seconds: 1200,
      question_count: 12,
      task_types: ["true_false_not_given"],
    },
  ],
};

const emptyCatalog: CatalogResponse = {
  schema_version: "catalog.v1",
  items: [],
};

function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TodayPage", () => {
  it("opens the preferred available practice by its canonical content id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const pathname = new URL(String(input), "https://ielts.example").pathname;
        return pathname === "/api/v1/practice/sets"
          ? response(sets)
          : response(emptyCatalog);
      }),
    );
    const onOpenPractice = vi.fn();
    const user = userEvent.setup();

    render(<TodayPage onOpenPractice={onOpenPractice} />);

    expect(
      await screen.findByRole("heading", {
        name: "Pocket wetlands above the city",
      }),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-today-hero]")).toBeInTheDocument();
    expect(document.querySelector("[data-lead-mosaic]")).toBeInTheDocument();
    expect(document.querySelectorAll(".latest-strip__item")).toHaveLength(4);
    expect(document.querySelectorAll(".today-index__library [data-editorial-story]")).toHaveLength(4);
    const visibleSources = Array.from(
      document.querySelectorAll<HTMLImageElement>(
        "[data-today-hero] img, .today-index__library img",
      ),
      (image) => image.getAttribute("src"),
    );
    expect(new Set(visibleSources).size).toBe(visibleSources.length);
    await user.click(
      screen.getByRole("link", {
        name: /开始.*Pocket wetlands above the city/u,
      }),
    );

    expect(onOpenPractice).toHaveBeenCalledWith(
      `direct:${PREFERRED_TODAY_SET_ID}`,
    );
  });

  it("uses the first direct set when the preferred set is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const pathname = new URL(String(input), "https://ielts.example").pathname;
        return pathname === "/api/v1/practice/sets"
          ? response({ ...sets, sets: sets.sets.slice(0, 1) })
          : response(emptyCatalog);
      }),
    );

    render(<TodayPage onOpenPractice={vi.fn()} />);

    expect(
      await screen.findByRole("heading", { name: "Fallback reading" }),
    ).toBeInTheDocument();
  });
});
