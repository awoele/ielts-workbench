import { expect, test, type Page } from "@playwright/test";

const set = {
  set_id: "editorial-layout-reading-v1",
  revision: 1,
  slug: "editorial-layout-reading-v1",
  title: "Lighting the Night",
  description: "A focused reading practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1200,
  question_count: 12,
  task_types: ["multiple_choice"],
} as const;

const emptyProgress = {
  schema_version: "progress.v1",
  summary: {
    attempt_count: 0,
    correct: 0,
    total: 0,
    accuracy_percent: 0,
  },
  recent_attempts: [],
  sync_sequence: 0,
  history_truncated: false,
  coach: {
    conclusion: "练习证据不足。",
    evidence: [],
    priorities: [],
    next_session: null,
  },
} as const;

async function mockEditorialLayoutApi(page: Page): Promise<void> {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;

    if (request.method() === "GET" && pathname === "/api/v1/auth/session") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          authenticated: true,
          expires_at: "2099-01-01T00:00:00.000Z",
        },
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/catalog") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: { schema_version: "catalog.v1", items: [] },
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/practice/sets") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: { schema_version: "practice-set-list.v1", sets: [set] },
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/progress") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: emptyProgress,
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/attempts") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          schema_version: "attempt-list.v1",
          records: [],
          next_after: 0,
          has_more: false,
          sync_sequence: 0,
        },
      });
      return;
    }

    if (request.method() === "POST" && pathname === "/api/v1/attempts/import") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          schema_version: "attempt-import.v1",
          records: [],
          sync_sequence: 0,
        },
      });
      return;
    }

    await route.fulfill({
      status: 501,
      contentType: "application/json",
      json: {
        error: {
          code: "unexpected_e2e_request",
          message: request.method() + " " + pathname + " was not mocked.",
        },
      },
    });
  });
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "portrait", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
] as const) {
  test(viewport.name + " uses the editorial card contract", async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockEditorialLayoutApi(page);
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: set.title }),
    ).toBeVisible();
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(page.locator("[data-lead-mosaic]")).toBeVisible();
    await expect(page.locator("[data-lead-mosaic]")).toHaveAttribute(
      "data-secondary-count",
      "0",
    );
    await expect(page.locator(".editorial-story-card").first()).toHaveCSS(
      "border-radius",
      "0px",
    );
    await expect(
      page.locator(".media-frame img").first(),
    ).toBeVisible();
    await expect(page.locator(".site-masthead__continue")).toHaveCSS(
      "background-color",
      "rgb(229, 57, 53)",
    );
    await expect(page.locator("#main-content")).toHaveCSS("box-shadow", "none");

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}
