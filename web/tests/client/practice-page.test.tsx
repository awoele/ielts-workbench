import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PracticePage } from "../../src/client/pages/PracticePage";
import { practicePath } from "../../src/client/app/router";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecordStore,
} from "../../src/client/practice/device-records";
import {
  createStudySessionStore,
  type StudyLoopStorage,
} from "../../src/client/study-loop/session-store";
import type {
  PracticeQuestion,
  PracticeSetDetail,
  PracticeSetListResponse,
  PracticeSetResponse,
  PracticeSetSummary,
  PracticeSubmissionResponse,
  SubmitPracticeRequest,
} from "../../src/shared/practice";

const SET_ID = "original-reading-pocket-wetlands-v1";
const catalog = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/catalog.v1.json"), "utf8"),
) as unknown;

const setSummary: PracticeSetSummary = {
  set_id: SET_ID,
  revision: 1,
  slug: "pocket-wetlands",
  title: "Pocket wetlands above the city",
  description: "一组关于城市微型湿地的原创 Academic Reading 练习。",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 12,
  task_types: [
    "multiple_choice",
    "true_false_not_given",
    "sentence_completion",
  ],
};

const questions: PracticeQuestion[] = [
  {
    question_id: "wetlands-q01",
    number: 1,
    task_type: "multiple_choice",
    question_type: "single_choice",
    prompt: "Which structure held the first trial wetland?",
    options: [
      { value: "A", label: "A rooftop basin" },
      { value: "B", label: "A railway tunnel" },
      { value: "C", label: "A public fountain" },
    ],
    answer_limit: null,
  },
  {
    question_id: "wetlands-q02",
    number: 2,
    task_type: "true_false_not_given",
    question_type: "true_false_not_given",
    prompt: "The first project was funded entirely by residents.",
    options: [
      { value: "TRUE", label: "TRUE" },
      { value: "FALSE", label: "FALSE" },
      { value: "NOT_GIVEN", label: "NOT GIVEN" },
    ],
    answer_limit: null,
  },
  {
    question_id: "wetlands-q03",
    number: 3,
    task_type: "sentence_completion",
    question_type: "gap_fill",
    prompt: "Complete the sentence: The shallow habitat behaved like a ____.",
    options: [],
    answer_limit: "ONE WORD ONLY",
  },
  ...Array.from({ length: 9 }, (_, index): PracticeQuestion => {
    const number = index + 4;
    return {
      question_id: `wetlands-q${String(number).padStart(2, "0")}`,
      number,
      task_type: "sentence_completion",
      question_type: "gap_fill",
      prompt: `Complete statement ${number}.`,
      options: [],
      answer_limit: "NO MORE THAN TWO WORDS",
    };
  }),
];

const practiceSet: PracticeSetDetail = {
  ...setSummary,
  instructions: "阅读文章并回答第 1–12 题。未答题目也可以一起提交核对。",
  passage: {
    title: "Pocket wetlands",
    sections: [
      {
        section_label: "A",
        text: "A rooftop basin became the first small wetland in the trial.",
      },
      {
        section_label: "B",
        text: "Researchers described the shallow habitat as a marsh.",
      },
    ],
  },
  questions,
};

const listResponse: PracticeSetListResponse = {
  schema_version: "practice-set-list.v1",
  sets: [setSummary],
};

const detailResponse: PracticeSetResponse = {
  schema_version: "practice-set.v1",
  set: practiceSet,
};

const expectedByQuestion = new Map<string, string>([
  ["wetlands-q01", "A"],
  ["wetlands-q02", "FALSE"],
  ["wetlands-q03", "marsh"],
  ...Array.from({ length: 9 }, (_, index): [string, string] => {
    const number = index + 4;
    return [
      `wetlands-q${String(number).padStart(2, "0")}`,
      `answer-${number}`,
    ];
  }),
]);

function submissionFor(
  request: SubmitPracticeRequest,
): PracticeSubmissionResponse {
  const learnerAnswers = new Map(
    request.answers.map((answer) => [answer.question_id, answer.response]),
  );
  const results = questions.map((question) => {
    const learnerResponse = learnerAnswers.get(question.question_id) ?? null;
    const expectedAnswer = expectedByQuestion.get(question.question_id) ?? "";
    const isCorrect =
      learnerResponse?.trim().toLocaleLowerCase("en") ===
      expectedAnswer.toLocaleLowerCase("en");

    return {
      question_id: question.question_id,
      number: question.number,
      task_type: question.task_type,
      prompt: question.prompt,
      learner_response: learnerResponse,
      normalized_response: learnerResponse?.trim().toLocaleLowerCase("en") ?? null,
      is_correct: isCorrect,
      expected_answers: [expectedAnswer],
      explanation: `解析 ${question.number}：根据文章信息核对。`,
      evidence: `原文证据 ${question.number}。`,
    };
  });
  const correctCount = results.filter((result) => result.is_correct).length;

  return {
    schema_version: "practice-submission.v1",
    set_id: SET_ID,
    attempt_id: request.attempt_id ?? "server-attempt-01",
    submitted_at: "2026-07-22T09:30:00.000Z",
    answered_count: request.answers.length,
    question_count: questions.length,
    correct_count: correctCount,
    accuracy_percent: Number(
      ((correctCount / questions.length) * 100).toFixed(2),
    ),
    results,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type FetchHandler = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function installPracticeServer(
  override?: FetchHandler,
): ReturnType<typeof vi.fn<FetchHandler>> {
  const handler: FetchHandler = async (input, init) => {
    if (override !== undefined) {
      const overridden = await override(input, init);
      if (overridden.status !== 418) {
        return overridden;
      }
    }

    const path = String(input);
    const method = init?.method ?? "GET";
    if (path === "/api/v1/catalog" && method === "GET") {
      return jsonResponse(catalog);
    }
    if (path === "/api/v1/practice/sets" && method === "GET") {
      return jsonResponse(listResponse);
    }
    if (path === `/api/v1/practice/sets/${SET_ID}` && method === "GET") {
      return jsonResponse(detailResponse);
    }
    if (
      path === `/api/v1/practice/sets/${SET_ID}/submit` &&
      method === "POST"
    ) {
      const request = JSON.parse(String(init?.body)) as SubmitPracticeRequest;
      return jsonResponse(submissionFor(request));
    }

    return jsonResponse(
      { error: { code: "not_found", message: "Missing test route." } },
      404,
    );
  };
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/practice");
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
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PracticePage", () => {
  it("renders a focused landing that delegates discovery to Library", () => {
    render(<PracticePage contentId={null} />);

    expect(screen.getByRole("heading", { name: "练习" })).toBeVisible();
    for (const [label, skill] of [
      ["Listening", "listening"],
      ["Reading", "reading"],
      ["Writing", "writing"],
      ["Speaking", "speaking"],
    ] as const) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute(
        "href",
        `/library/practice?skill=${skill}`,
      );
    }
    expect(screen.getByRole("link", { name: "使用我的材料" })).toHaveAttribute(
      "href",
      "/practice/user-material",
    );
    expect(screen.queryByText("个人工具")).not.toBeInTheDocument();
    expect(screen.queryByText("学习工具")).not.toBeInTheDocument();
  });

  it("puts answer checking, drafts, and feedback inside the material context", async () => {
    installPracticeServer();
    const user = userEvent.setup();
    render(<PracticePage contentId="user-material" />);

    expect(screen.getByRole("heading", { name: "使用我的材料" })).toBeVisible();
    expect(screen.getByRole("button", { name: "答题核对" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("heading", { name: "自有材料答题纸" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "外部题源答题器" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "写作与口语稿" }));
    expect(screen.getByRole("heading", { name: "本机练习稿纸" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "自有材料答题纸" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "练习反馈" }));
    expect(screen.getByRole("heading", { name: "AI 练习批改" })).toBeVisible();
    expect(screen.queryByText("个人工具")).not.toBeInTheDocument();
  });

  it("opens an exact website source without rendering the catalog", async () => {
    installPracticeServer();
    render(<PracticePage contentId="website:mentor-roman-tunnels" />);

    expect(
      await screen.findByRole("heading", { name: "Roman Tunnels" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索题目")).not.toBeInTheDocument();
    expect(screen.queryByText("个人工具")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "返回练习库" })).toHaveAttribute(
      "href",
      "/library/practice",
    );
  });

  it("shows an actionable unavailable state for an unknown exact id", async () => {
    installPracticeServer();
    render(<PracticePage contentId="website:removed-source" />);

    expect(
      await screen.findByRole("heading", { name: "练习不可用" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "返回练习库" })).toHaveAttribute(
      "href",
      "/library/practice",
    );
  });

  it("loads a direct practice only from its exact route id", async () => {
    installPracticeServer();
    render(<PracticePage contentId={`direct:${SET_ID}`} />);

    expect(
      await screen.findByRole("heading", { name: setSummary.title }),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-practice-header]")).toBeInTheDocument();
    const sessionSummary = document.querySelector("[data-practice-summary]");
    expect(sessionSummary).toBeInTheDocument();
    expect(sessionSummary).toContainElement(
      screen.getByRole("heading", { name: setSummary.title }),
    );
    expect(
      sessionSummary?.querySelector('dl[aria-label="练习概览"]'),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-practice-passage]")).toBeInTheDocument();
    expect(document.querySelector("[data-answer-sheet]")).toBeInTheDocument();
    expect(screen.getByLabelText("第 3 题答案")).toHaveAttribute(
      "aria-describedby",
      "wetlands-q03-answer-limit",
    );
    expect(screen.getByRole("link", { name: "返回练习库" })).toHaveAttribute(
      "href",
      "/library/practice",
    );
  });

  it("resumes the exact local session, autosaves answers, and completes it only after submit succeeds", async () => {
    installPracticeServer();
    const user = userEvent.setup();
    const contentId = `direct:${SET_ID}`;
    const sessionStore = createStudySessionStore(
      window.localStorage,
      () => "2026-07-29T08:00:00.000Z",
    );
    const session = sessionStore.start({
      contentId,
      kind: "exercise",
      title: practiceSet.title,
      href: practicePath(contentId),
    });
    sessionStore.saveProgress(session.id, {
      answers: { "wetlands-q01": "A" },
      notes: "",
      position: {
        questionId: "wetlands-q01",
        elapsedSeconds: 0,
        readingPercent: null,
      },
    });

    render(<PracticePage contentId={contentId} />);

    expect(
      await screen.findByRole("radio", { name: "A rooftop basin" }),
    ).toBeChecked();
    await user.type(screen.getByLabelText("第 3 题答案"), "marsh");
    expect(sessionStore.getByContentId(contentId)?.answers).toMatchObject({
      "wetlands-q01": "A",
      "wetlands-q03": "marsh",
    });

    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));
    expect(
      await screen.findByRole("heading", { name: "2 / 12" }),
    ).toBeVisible();
    expect(sessionStore.listActive()).toEqual([]);
  });

  it("keeps the submitted result when local session and device writes fail", async () => {
    const fetchMock = installPracticeServer();
    const user = userEvent.setup();
    const throwingStorage: StudyLoopStorage = {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new Error("device storage unavailable");
      },
    };
    const throwingDeviceStore: DevicePracticeRecordStore = {
      save: () => {
        throw new Error("practice record write failed");
      },
      replaceAll: () => [],
      list: () => [],
      get: () => null,
      clear: () => undefined,
    };

    render(
      <PracticePage
        contentId={`direct:${SET_ID}`}
        sessionStore={createStudySessionStore(throwingStorage)}
        deviceRecordStore={throwingDeviceStore}
      />,
    );
    await screen.findByRole("heading", { name: setSummary.title });
    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));

    expect(
      await screen.findByRole("heading", { name: "0 / 12" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("本机作答记录");
    expect(screen.getByRole("alert")).toHaveTextContent("本机练习进度");
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/submit")),
    ).toHaveLength(1);
  });

  it("runs list → detail → mixed answers → review, saves the record, and restarts cleanly", async () => {
    const fetchMock = installPracticeServer();
    const user = userEvent.setup();
    render(<PracticePage contentId={`direct:${SET_ID}`} />);
    await screen.findByRole("heading", { name: setSummary.title });

    expect(screen.getByRole("heading", { name: "Pocket wetlands" })).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "练习区域快捷切换" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "看原文" })).toHaveAttribute(
      "href",
      "#reading-passage",
    );
    expect(screen.getByRole("link", { name: "去答题" })).toHaveAttribute(
      "href",
      "#answer-sheet",
    );
    expect(screen.getAllByRole("group")).toHaveLength(12);
    expect(screen.queryByText("正确答案")).not.toBeInTheDocument();
    expect(screen.queryByText("解析 1：根据文章信息核对。")).not.toBeInTheDocument();
    expect(screen.queryByText("证据：原文证据 1。")).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "A rooftop basin" }));
    await user.click(screen.getByRole("radio", { name: "NOT GIVEN" }));
    await user.type(screen.getByLabelText("第 3 题答案"), "marsh");

    expect(screen.getByText("还有 9 题未答；仍可提交。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));

    expect(
      await screen.findByRole("heading", { name: "2 / 12" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("正确")).toHaveLength(2);
    expect(screen.getAllByText("需复习")).toHaveLength(10);
    expect(screen.getByText("解析 3：根据文章信息核对。")).toBeInTheDocument();
    expect(screen.getByText("证据：原文证据 3。")).toBeInTheDocument();
    expect(screen.getAllByText("未作答")).toHaveLength(9);

    const submitCall = fetchMock.mock.calls.find(
      ([input]) => String(input).endsWith("/submit"),
    );
    expect(submitCall).toBeDefined();
    expect(JSON.parse(String(submitCall?.[1]?.body))).toEqual({
      attempt_id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      ),
      answers: [
        { question_id: "wetlands-q01", response: "A" },
        { question_id: "wetlands-q02", response: "NOT_GIVEN" },
        { question_id: "wetlands-q03", response: "marsh" },
      ],
    });

    const records = createDevicePracticeRecordStore().list();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      practice_id: SET_ID,
      attempt_id: JSON.parse(String(submitCall?.[1]?.body)).attempt_id,
      submitted_at: "2026-07-22T09:30:00.000Z",
      answers: {
        "wetlands-q01": "A",
        "wetlands-q02": "NOT_GIVEN",
        "wetlands-q03": "marsh",
      },
      correct: 2,
      total: 12,
      marking_mode: "server_marked",
    });
    expect(records[0]?.question_results).toHaveLength(12);

    await user.click(screen.getByRole("button", { name: "立即重做" }));

    expect(screen.queryByRole("heading", { name: "2 / 12" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "A rooftop basin" })).not.toBeChecked();
    expect(screen.getByLabelText("第 3 题答案")).toHaveValue("");
    expect(screen.getByText("还有 12 题未答；仍可提交。")).toBeInTheDocument();
  });

  it("allows a completely unanswered set to be submitted and records an empty answer map", async () => {
    const fetchMock = installPracticeServer();
    const user = userEvent.setup();
    render(<PracticePage contentId={`direct:${SET_ID}`} />);
    await screen.findByRole("heading", { name: setSummary.title });
    expect(screen.getByText("还有 12 题未答；仍可提交。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));

    expect(
      await screen.findByRole("heading", { name: "0 / 12" }),
    ).toBeInTheDocument();
    const submitCall = fetchMock.mock.calls.find(
      ([input]) => String(input).endsWith("/submit"),
    );
    expect(JSON.parse(String(submitCall?.[1]?.body))).toEqual({
      attempt_id: expect.any(String),
      answers: [],
    });
    expect(createDevicePracticeRecordStore().list()[0]?.answers).toEqual({});
  });

  it("reuses the browser attempt UUID when a submission response must be retried", async () => {
    let failSubmit = true;
    const fetchMock = installPracticeServer(async (input) => {
      if (String(input).endsWith("/submit") && failSubmit) {
        failSubmit = false;
        return jsonResponse(
          {
            error: {
              code: "temporary_failure",
              message: "暂时无法保存，请重试。",
            },
          },
          503,
        );
      }
      return new Response(null, { status: 418 });
    });
    const user = userEvent.setup();
    render(<PracticePage contentId={`direct:${SET_ID}`} />);
    await screen.findByRole("heading", { name: setSummary.title });
    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "暂时无法保存，请重试。",
    );
    expect(
      createStudySessionStore().getByContentId(`direct:${SET_ID}`),
    ).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "提交并核对答案" }));
    expect(await screen.findByRole("heading", { name: "0 / 12" })).toBeVisible();

    const submissions = fetchMock.mock.calls
      .filter(([input]) => String(input).endsWith("/submit"))
      .map(([, init]) => JSON.parse(String(init?.body)) as SubmitPracticeRequest);
    expect(submissions).toHaveLength(2);
    expect(submissions[0]?.attempt_id).toBe(submissions[1]?.attempt_id);
  });

  it("shows the API error and retries an exact direct set without exposing answers", async () => {
    let failDetail = true;
    installPracticeServer(async (input) => {
      if (String(input) === `/api/v1/practice/sets/${SET_ID}` && failDetail) {
        return jsonResponse(
          {
            error: {
              code: "practice_unavailable",
              message: "练习服务正在维护，请稍后再试。",
            },
          },
          503,
        );
      }
      return new Response(null, { status: 418 });
    });
    const user = userEvent.setup();
    render(<PracticePage contentId={`direct:${SET_ID}`} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "练习服务正在维护，请稍后再试。",
    );
    expect(screen.queryByText("正确答案")).not.toBeInTheDocument();

    failDetail = false;
    await user.click(screen.getByRole("button", { name: "重新加载" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: setSummary.title })).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
