import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryPracticeBrowser } from "../../src/client/components/LibraryPracticeBrowser";
import {
  FAVORITE_STORAGE_KEY,
  loadFavoriteIds,
} from "../../src/client/practice/favorites";
import { buildPracticeIndex } from "../../src/client/practice/question-index";
import {
  createQueueStore,
  STUDY_QUEUE_STORAGE_KEY,
} from "../../src/client/study-loop/queue-store";
import type { PracticeSetSummary } from "../../src/shared/practice";

const directSet: PracticeSetSummary = {
  set_id: "queue-reading",
  revision: 1,
  slug: "queue-reading",
  title: "Queue reading",
  description: "Repository-authored synthetic practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 12,
  task_types: ["multiple_choice"],
};

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("practice discovery relations", () => {
  it("keeps Save and Queue independent in both directions", async () => {
    const user = userEvent.setup();
    const [item] = buildPracticeIndex([directSet], [], []);
    render(
      <LibraryPracticeBrowser
        items={[item!]}
        status="ready"
        initialSkill="all"
        onRetry={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "保存：Queue reading" }));
    expect(loadFavoriteIds()).toEqual(["direct:queue-reading"]);
    expect(createQueueStore(window.localStorage).list()).toEqual([]);
    expect(window.localStorage.getItem(STUDY_QUEUE_STORAGE_KEY)).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "稍后练：Queue reading" }),
    );
    expect(createQueueStore(window.localStorage).list()).toMatchObject([
      { contentId: "direct:queue-reading", position: 0 },
    ]);
    expect(loadFavoriteIds()).toEqual(["direct:queue-reading"]);
    expect(
      screen.getByRole("button", { name: "已加入稍后练：Queue reading" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      screen.getByRole("button", { name: "取消保存：Queue reading" }),
    );
    expect(loadFavoriteIds()).toEqual([]);
    expect(createQueueStore(window.localStorage).list()).toHaveLength(1);
    expect(window.localStorage.getItem(FAVORITE_STORAGE_KEY)).toBe("[]");

    await user.click(
      screen.getByRole("button", { name: "已加入稍后练：Queue reading" }),
    );
    expect(createQueueStore(window.localStorage).list()).toEqual([]);
    expect(loadFavoriteIds()).toEqual([]);
  });
});
