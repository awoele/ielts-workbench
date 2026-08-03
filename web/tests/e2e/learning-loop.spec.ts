import { expect, test, type Page } from "@playwright/test";

const set = {
  set_id: "loop-reading-evidence-v1",
  revision: 1,
  slug: "loop-reading-evidence-v1",
  title: "Reading evidence loop",
  description: "Repository-authored synthetic loop fixture.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 900,
  question_count: 1,
  task_types: ["multiple_choice"],
} as const;

const detail = {
  ...set,
  instructions: "Read the passage and answer Question 1.",
  passage: {
    title: "Courtyard wetlands",
    sections: [
      {
        section_label: "A",
        text: "Pocket wetlands can reduce urban heat around dense courtyards.",
      },
    ],
  },
  questions: [
    {
      question_id: "loop-q01",
      number: 1,
      task_type: "multiple_choice",
      question_type: "single_choice",
      prompt: "What can pocket wetlands reduce?",
      options: [
        { value: "A", label: "Urban heat" },
        { value: "B", label: "Building height" },
      ],
      answer_limit: null,
    },
  ],
};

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

async function mockLoopApi(page: Page): Promise<void> {
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;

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
    if (
      request.method() === "GET" &&
      pathname === `/api/v1/practice/sets/${set.set_id}`
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: { schema_version: "practice-set.v1", set: detail },
      });
      return;
    }
    if (
      request.method() === "POST" &&
      pathname === `/api/v1/practice/sets/${set.set_id}/submit`
    ) {
      const body = request.postDataJSON() as { attempt_id?: string };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          schema_version: "practice-submission.v1",
          attempt_id: body.attempt_id ?? "loop-attempt",
          set_id: set.set_id,
          submitted_at: "2026-07-29T08:00:00.000Z",
          answered_count: 1,
          question_count: 1,
          correct_count: 0,
          accuracy_percent: 0,
          results: [
            {
              question_id: "loop-q01",
              number: 1,
              task_type: "multiple_choice",
              prompt: "What can pocket wetlands reduce?",
              learner_response: "B",
              normalized_response: "B",
              is_correct: false,
              expected_answers: ["A"],
              explanation: "The passage names heat, not building height.",
              evidence: "Pocket wetlands can reduce urban heat.",
            },
          ],
        },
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
          message: `${request.method()} ${pathname} was not mocked.`,
        },
      },
    });
  });
}

async function expectNoPageOverflow(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
}

async function openPrimary(page: Page, name: "今日"): Promise<void> {
  const navigation = page.getByRole("navigation", { name: "主导航" });
  if (!(await navigation.isVisible())) {
    await page.getByRole("button", { name: "打开导航" }).click();
    await expect(navigation).toBeVisible();
  }
  await navigation.getByRole("link", { name }).click();
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const) {
  test(`${viewport.name} completes queue → practice → Review → Today`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockLoopApi(page);
    await page.goto("/library/practice");
    await expect(page).toHaveTitle("IELTS Workbench · 个人雅思学习台");

    await page.getByRole("button", { name: `稍后练：${set.title}` }).click();
    await expect(
      page.getByRole("button", { name: `已加入稍后练：${set.title}` }),
    ).toHaveAttribute("aria-pressed", "true");
    await expectNoPageOverflow(page);

    await openPrimary(page, "今日");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(set.title);
    await page.getByRole("link", { name: "开始", exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/practice/${encodeURIComponent(`direct:${set.set_id}`)}$`, "u"),
    );

    await page.getByLabel("Building height").check();
    await page.getByRole("button", { name: "提交并核对答案" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "0 / 1" })).toBeVisible();
    await expectNoPageOverflow(page);

    await page.getByRole("button", { name: "摘录词句" }).click();
    await page.getByLabel("摘录内容").fill("urban heat");
    await page.getByRole("button", { name: "保存摘录" }).click();
    await expect(page.getByRole("status")).toContainText("已加入词句复习");
    await page.getByRole("button", { name: "复盘错题" }).click();
    await expect(page).toHaveURL(/\/review\/history\/[^/]+$/u);
    await expect(page.getByRole("heading", { level: 1, name: set.title })).toBeVisible();
    await expect(page.getByRole("heading", { name: "本机错题证据" })).toBeVisible();
    await expectNoPageOverflow(page);

    await openPrimary(page, "今日");
    await expect(page.getByRole("heading", { level: 1, name: "1 项到期复习" })).toBeVisible();
    await page.getByRole("link", { name: "复习 1 项", exact: true }).click();
    await expect(page).toHaveURL(/\/review\?item=/u);
    await page.getByRole("link", { name: /urban heat/u }).click();
    await expect(page).toHaveURL(/\/review\/vocabulary$/u);

    const card = page.getByRole("button", { name: "查看卡片释义：urban heat" });
    await card.click();
    await page.getByRole("button", { name: "记住了" }).click();
    await expect(page.getByText("本次到期已完成")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "复盘分区" }),
    ).toHaveCSS("overflow-x", "auto");
    await expectNoPageOverflow(page);

    for (const reviewScreen of [
      { path: "/review/mistakes", heading: "错题复盘" },
      { path: "/review/history", heading: "学习记录" },
    ]) {
      await page.goto(reviewScreen.path);
      await expect(
        page.getByRole("heading", { level: 1, name: reviewScreen.heading }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "复盘分区" }),
      ).toBeVisible();
      await expectNoPageOverflow(page);
    }

    await openPrimary(page, "今日");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(set.title);
    await expect(
      page.getByRole("heading", { level: 1, name: "1 项到期复习" }),
    ).toHaveCount(0);
    await expectNoPageOverflow(page);
  });
}
