import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import type { PracticeSetSummary } from "../../src/shared/practice";
import { LIVE_PRACTICE_ITEMS } from "../../src/client/practice/live-practice-items";
import {
  buildPracticeIndex,
  findPracticeItem,
  filterPracticeIndex,
  getPracticeIndexTotals,
  paginatePracticeIndex,
} from "../../src/client/practice/question-index";

const catalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/catalog.v1.json"), "utf8"),
) as CatalogResponse;

const directSets: PracticeSetSummary[] = Array.from(
  { length: 8 },
  (_, index) => ({
    set_id: `direct-reading-${index + 1}`,
    revision: 1,
    slug: `direct-reading-${index + 1}`,
    title: `Direct reading set ${index + 1}`,
    description: "Original Academic Reading practice.",
    exam_variant: "academic",
    skill: "reading",
    source_class: "synthetic",
    public_label: "ORIGINAL PRACTICE",
    duration_seconds: 1_200,
    question_count: 12,
    task_types: ["multiple_choice", "sentence_completion"],
  }),
);

describe("practice question index", () => {
  const index = buildPracticeIndex(
    directSets,
    catalog.items,
    LIVE_PRACTICE_ITEMS,
  );

  it("merges the existing direct, official and reviewed live inventories", () => {
    expect(getPracticeIndexTotals(index)).toEqual({
      items: 122,
      countedQuestions: 204,
      direct: 8,
      official: 29,
      website: 85,
    });
    expect(new Set(index.map((item) => item.id)).size).toBe(index.length);
  });

  it("keeps exact official page locators available to the viewer", () => {
    const matchingHeadings = index.find(
      (item) =>
        item.kind === "official" &&
        item.item.exercise_id ===
          "official.ielts-org-2023.reading.matching-headings.v1",
    );

    expect(matchingHeadings?.kind).toBe("official");
    if (matchingHeadings?.kind !== "official") {
      throw new Error("Expected the official matching-headings task.");
    }
    expect(matchingHeadings.item.resources[0]).toMatchObject({
      role: "question_document",
      page_start: 15,
      page_end: 17,
    });
  });

  it("finds only the exact canonical content id", () => {
    expect(
      findPracticeItem(index, "direct:direct-reading-1")?.title,
    ).toBe("Direct reading set 1");
    expect(findPracticeItem(index, "direct:direct-reading")).toBeNull();
    expect(findPracticeItem(index, "direct:missing")).toBeNull();
  });

  it("filters by source kind, skill and title/source text", () => {
    expect(
      filterPracticeIndex(index, {
        query: "",
        kind: "official",
        skill: "all",
      }),
    ).toHaveLength(29);

    const romanTunnels = filterPracticeIndex(index, {
      query: "roman tunnels",
      kind: "website",
      skill: "reading",
    });
    expect(romanTunnels).toHaveLength(1);
    expect(romanTunnels[0]?.sourceLabel).toBe("IELTS Mentor");
  });

  it("paginates a large first screen and clamps invalid pages", () => {
    const first = paginatePracticeIndex(index, 1, 24);
    expect(first.items).toHaveLength(24);
    expect(first.pageCount).toBe(6);
    expect(first.totalItems).toBe(122);

    const last = paginatePracticeIndex(index, 99, 24);
    expect(last.page).toBe(6);
    expect(last.items).toHaveLength(2);
  });
});
