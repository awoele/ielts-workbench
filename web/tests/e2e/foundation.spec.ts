import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const catalog = JSON.parse(
  readFileSync(
    new URL("../../content/catalog.v1.json", import.meta.url),
    "utf8",
  ),
) as {
  schema_version: "catalog.v1";
  items: Array<{
    exercise_id: string;
    title: string;
    source_class: "official_sample" | "synthetic";
  }>;
};

const todaySet = {
  set_id: "original-reading-pocket-wetlands-v1",
  revision: 1,
  slug: "pocket-wetlands",
  title: "Pocket wetlands above the city",
  description: "A focused original Academic Reading practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1200,
  question_count: 1,
  task_types: ["multiple_choice"],
} as const;

const todaySetDetail = {
  ...todaySet,
  instructions: "Read the passage and answer Question 1.",
  passage: {
    title: "Pocket wetlands",
    sections: [
      {
        section_label: "A",
        text: "Small wetlands can reduce heat around dense urban courtyards.",
      },
    ],
  },
  questions: [
    {
      question_id: "wetlands-q01",
      number: 1,
      task_type: "multiple_choice",
      question_type: "single_choice",
      prompt: "What can the wetlands reduce?",
      options: [
        { value: "A", label: "Urban heat" },
        { value: "B", label: "Building height" },
      ],
      answer_limit: null,
    },
  ],
};

const officialItem = catalog.items.find(
  (item) => item.source_class === "official_sample",
);

if (officialItem === undefined) {
  throw new Error("Expected one official sample in the public catalog.");
}

type SessionMode = "anonymous" | "authenticated";

test.beforeEach(async ({ request }) => {
  const response = await request.get("/api/v1/health");
  expect(response.ok()).toBe(true);
  await expect(response.json()).resolves.toEqual({
    schema_version: "health.v1",
    status: "ok",
    app_version: "e2e",
  });
});

async function gotoWorkbench(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveTitle("IELTS Workbench · 个人雅思学习台");
}

async function mockApi(page: Page, sessionMode: SessionMode): Promise<void> {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;

    if (request.method() === "GET" && pathname === "/api/v1/auth/session") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json:
          sessionMode === "authenticated"
            ? {
                authenticated: true,
                expires_at: "2099-01-01T00:00:00.000Z",
              }
            : { authenticated: false },
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/catalog") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: catalog,
      });
      return;
    }

    if (request.method() === "GET" && pathname === "/api/v1/practice/sets") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          schema_version: "practice-set-list.v1",
          sets: [todaySet],
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      pathname === `/api/v1/practice/sets/${todaySet.set_id}`
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          schema_version: "practice-set.v1",
          set: todaySetDetail,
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
          message: `${request.method()} ${pathname} was not mocked.`,
        },
      },
    });
  });
}

test("anonymous visitors see the private login page", async ({ page }) => {
  await mockApi(page, "anonymous");
  await gotoWorkbench(page, "/");

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "进入学习台",
    }),
  ).toBeVisible();
  await expect(page.getByLabel("访问口令")).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "进入学习台" })).toBeDisabled();
  await expect(page.getByText("IELTS", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("authenticated learners can move from Today into the exact practice", async ({
  page,
}) => {
  await mockApi(page, "authenticated");
  await gotoWorkbench(page, "/");

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: todaySet.title,
    }),
  ).toBeVisible();

  await page.getByRole("link", { name: "开始", exact: true }).click();

  await expect(page).toHaveURL(
    /\/practice\/direct%3Aoriginal-reading-pocket-wetlands-v1$/u,
  );
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: todaySet.title,
    }),
  ).toBeVisible();
});

test("desktop rail supports keyboard navigation and moves focus to content", async ({
  page,
}) => {
  await mockApi(page, "authenticated");
  await gotoWorkbench(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const rail = page.locator(".navigation-rail");
  const mobileNavigation = page.locator(".mobile-navigation");
  const libraryLink = page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("link", { name: "资料库" });

  await expect(rail).toBeVisible();
  await expect(mobileNavigation).toBeHidden();

  await libraryLink.focus();
  await expect(libraryLink).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/library$/u);
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(libraryLink).toHaveAttribute("aria-current", "page");
});

test("390px masthead menu is usable without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page, "authenticated");
  await gotoWorkbench(page, "/library");
  await expect(page.locator("#main-content h1")).toBeVisible();

  const masthead = page.locator(".navigation-rail");
  const navigation = page.getByRole("navigation", { name: "主导航" });
  const openMenu = page.getByRole("button", { name: "打开导航" });

  await expect(masthead).toBeVisible();
  await expect(openMenu).toBeVisible();
  await expect(navigation).toBeHidden();

  await openMenu.click();
  await expect(navigation).toBeVisible();
  await expect(page.getByRole("button", { name: "关闭导航" })).toBeVisible();

  await expect(navigation.getByRole("link")).toHaveCount(4);
  expect(await navigation.getByRole("link").allTextContents()).toEqual([
    "今日",
    "练习",
    "复盘",
    "资料库",
  ]);
  const settingsLink = page.locator(".site-masthead__settings");
  await expect(settingsLink).toBeVisible();
  await expect(settingsLink).toHaveAttribute("href", "/settings");
  await expect(navigation.locator(".site-masthead__settings")).toHaveCount(0);

  const libraryLink = navigation.getByRole("link", {
    name: "资料库",
  });
  await expect(libraryLink).toHaveAttribute("aria-current", "page");

  const overflow = await page.evaluate(() => ({
    body: document.body.scrollWidth - window.innerWidth,
    document: document.documentElement.scrollWidth - window.innerWidth,
  }));
  expect(overflow.body).toBeLessThanOrEqual(0);
  expect(overflow.document).toBeLessThanOrEqual(0);

  await navigation.getByRole("link", { name: "今日" }).click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: todaySet.title,
    }),
  ).toBeVisible();
});

test("reduced-motion preference removes the skip-link transition", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, "authenticated");
  await gotoWorkbench(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(
        () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    )
    .toBe(true);

  const transitionDuration = await page
    .getByRole("link", { name: "跳到主要内容" })
    .evaluate((element) => getComputedStyle(element).transitionDuration);
  const longestTransitionInSeconds = Math.max(
    ...transitionDuration
      .split(",")
      .map((duration) => Number.parseFloat(duration.trim())),
  );
  expect(longestTransitionInSeconds).toBeLessThanOrEqual(0.0001);
});

test("official resources always open in an isolated new tab", async ({
  page,
}) => {
  await mockApi(page, "authenticated");
  await gotoWorkbench(
    page,
    `/practice/${encodeURIComponent(`official:${officialItem.exercise_id}`)}`,
  );

  await expect(
    page.getByRole("heading", { level: 1, name: officialItem.title }),
  ).toBeVisible();

  const officialLink = page.getByRole("link", { name: "打开官方原件" });
  await expect(officialLink).toBeVisible();
  await expect(officialLink).toHaveAttribute(
    "href",
    /^https:\/\/ielts\.org\//u,
  );
  await expect(officialLink).toHaveAttribute("target", "_blank");
  await expect(officialLink).toHaveAttribute("rel", "noopener noreferrer");
});
