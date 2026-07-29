import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  OwnMaterialAnswerSheet,
  createOwnMaterialPracticeId,
  parseOwnMaterialAnswerKey,
  scoreOwnMaterialAnswers,
} from "../../src/client/components/OwnMaterialAnswerSheet";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecord,
} from "../../src/client/practice/device-records";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(
  URL,
  "createObjectURL",
);
const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(
  URL,
  "revokeObjectURL",
);

let createObjectUrl: ReturnType<typeof vi.fn>;
let revokeObjectUrl: ReturnType<typeof vi.fn>;

beforeEach(() => {
  let nextObjectUrl = 0;
  createObjectUrl = vi.fn(() => `blob:local-${++nextObjectUrl}`);
  revokeObjectUrl = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: createObjectUrl,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeObjectUrl,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalCreateObjectUrl === undefined) {
    Reflect.deleteProperty(URL, "createObjectURL");
  } else {
    Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
  }
  if (originalRevokeObjectUrl === undefined) {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  } else {
    Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrl);
  }
});

describe("own-material answer parsing and scoring", () => {
  it("trims variants, removes case-insensitive duplicates, and scores without case sensitivity", () => {
    const answerKey = parseOwnMaterialAnswerKey(
      "  A | a variant  \r\n TRUE | true \r\n shared garden ",
      3,
    );

    expect(answerKey).toEqual([
      ["A", "a variant"],
      ["TRUE"],
      ["shared garden"],
    ]);
    expect(
      scoreOwnMaterialAnswers(
        [" a ", "true", "SHARED GARDEN"],
        answerKey,
      ),
    ).toEqual({
      correct: 3,
      total: 3,
      results: [
        {
          number: 1,
          learnerAnswer: "a",
          acceptedAnswers: ["A", "a variant"],
          correct: true,
        },
        {
          number: 2,
          learnerAnswer: "true",
          acceptedAnswers: ["TRUE"],
          correct: true,
        },
        {
          number: 3,
          learnerAnswer: "SHARED GARDEN",
          acceptedAnswers: ["shared garden"],
          correct: true,
        },
      ],
    });
  });

  it("rejects line-count mismatches, blank lines, empty variants, and invalid counts", () => {
    expect(() => parseOwnMaterialAnswerKey("A\nB", 3)).toThrow(
      "答案键需要 3 行",
    );
    expect(() => parseOwnMaterialAnswerKey("A\n\nB", 3)).toThrow(
      "第 2 行不能为空",
    );
    expect(() => parseOwnMaterialAnswerKey("A||B", 1)).toThrow(
      "包含空的可接受答案",
    );
    expect(() => parseOwnMaterialAnswerKey("A", 0)).toThrow(
      "题数必须是 1–40",
    );
    expect(() => scoreOwnMaterialAnswers(["A"], [["A"], ["B"]])).toThrow(
      "作答数量与答案键数量不一致",
    );
  });

  it("creates a stable opaque practice id without embedding the material name", () => {
    const first = createOwnMaterialPracticeId("  Cambridge Book 01  ");
    const second = createOwnMaterialPracticeId("cambridge book 01");

    expect(first).toBe(second);
    expect(first).toMatch(/^own-material-[a-z0-9]+$/u);
    expect(first).not.toContain("cambridge");
  });
});

describe("OwnMaterialAnswerSheet", () => {
  it("previews local files, scores answers, and saves only a compact result", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const uploadAttempt = vi.fn(async (record: DevicePracticeRecord) => {
      expect(
        createDevicePracticeRecordStore(storage).get(record.attempt_id),
      ).not.toBeNull();
    });
    render(
      <OwnMaterialAnswerSheet
        storage={storage}
        now={() => new Date("2026-07-22T15:00:00.000Z")}
        createAttemptId={() => "own-attempt-01"}
        uploadAttempt={uploadAttempt}
      />,
    );

    await user.type(screen.getByLabelText("练习名称"), "Owned Reading Set");
    const count = screen.getByLabelText("题数");
    await user.clear(count);
    await user.type(count, "2");

    await user.upload(
      screen.getByLabelText(/题目 PDF/u),
      new File(["local-only-pdf"], "owned-paper.pdf", {
        type: "application/pdf",
      }),
    );
    await user.upload(
      screen.getByLabelText(/配套音频/u),
      new File(["local-only-audio"], "owned-audio.mp3", {
        type: "audio/mpeg",
      }),
    );
    await user.type(
      screen.getByLabelText("每行一道题；多个可接受答案用 | 分隔"),
      "A|alpha{enter}B",
    );
    await user.type(await screen.findByLabelText("第 1 题答案"), " a ");
    await user.type(screen.getByLabelText("第 2 题答案"), "wrong");

    await user.click(screen.getByRole("button", { name: "核对答案" }));

    expect(screen.getByLabelText("答对 1 题，共 2 题")).toHaveTextContent(
      "1 / 2",
    );
    expect(screen.getByText("A / alpha")).toBeInTheDocument();
    expect(screen.getByText("B", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("正确", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("错误", { exact: true })).toBeInTheDocument();

    const saved = createDevicePracticeRecordStore(storage).list();
    expect(saved).toEqual([
      {
        practice_id: createOwnMaterialPracticeId("Owned Reading Set"),
        attempt_id: "own-attempt-01",
        submitted_at: "2026-07-22T15:00:00.000Z",
        answers: { q1: "a", q2: "wrong" },
        question_results: [
          { question_id: "q1", correct: true },
          { question_id: "q2", correct: false },
        ],
        correct: 1,
        total: 2,
        title: "Owned Reading Set",
        skill: null,
        marking_mode: "self_marked",
      },
    ]);
    await waitFor(() => expect(uploadAttempt).toHaveBeenCalledOnce());

    const serialized = Array.from({ length: storage.length }, (_, index) =>
      storage.getItem(storage.key(index) ?? ""),
    ).join("");
    expect(serialized).not.toContain("owned-paper.pdf");
    expect(serialized).not.toContain("owned-audio.mp3");
    expect(serialized).not.toContain("local-only-pdf");
    expect(serialized).not.toContain("alpha");
    expect(serialized).not.toContain("access_phrase");

    await user.click(screen.getByRole("button", { name: "重新作答" }));
    expect(screen.queryByText("本次结果")).not.toBeInTheDocument();
    expect(screen.getByLabelText("第 1 题答案")).toHaveValue("");
    expect(screen.getByText("owned-paper.pdf")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "清空全部" }));
    expect(screen.getByLabelText("练习名称")).toHaveValue("");
    expect(screen.getByLabelText("题数")).toHaveValue(DEFAULT_COUNT_FOR_TEST);
    expect(screen.queryByText("owned-paper.pdf")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-1");
      expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-2");
    });
  });

  it("revokes replaced and mounted object URLs without persisting files", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <OwnMaterialAnswerSheet storage={new MemoryStorage()} />,
    );
    const pdfInput = screen.getByLabelText(/题目 PDF/u);

    await user.upload(
      pdfInput,
      new File(["first"], "first.pdf", { type: "application/pdf" }),
    );
    await user.upload(
      pdfInput,
      new File(["second"], "second.pdf", { type: "application/pdf" }),
    );
    await waitFor(() =>
      expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-1"),
    );

    await user.upload(
      screen.getByLabelText(/配套音频/u),
      new File(["audio"], "listen.wav", { type: "audio/wav" }),
    );
    unmount();

    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-2");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-3");
  });

  it("rejects bad files and answer-key mismatches without saving", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const storage = new MemoryStorage();
    render(<OwnMaterialAnswerSheet storage={storage} />);

    await user.upload(
      screen.getByLabelText(/题目 PDF/u),
      new File(["not pdf"], "notes.txt", { type: "text/plain" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "请选择 PDF 文件作为题目材料",
    );
    expect(createObjectUrl).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("练习名称"), "Local Set");
    const count = screen.getByLabelText("题数");
    await user.clear(count);
    await user.type(count, "2");
    await user.upload(
      screen.getByLabelText(/题目 PDF/u),
      new File(["pdf"], "valid.pdf", { type: "application/pdf" }),
    );
    await user.type(
      screen.getByLabelText("每行一道题；多个可接受答案用 | 分隔"),
      "A",
    );
    await user.click(screen.getByRole("button", { name: "核对答案" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "答案键需要 2 行，当前检测到 1 行",
    );
    expect(createDevicePracticeRecordStore(storage).list()).toEqual([]);
  });

  it("keeps the score visible when local result storage is unavailable", async () => {
    const user = userEvent.setup();
    const uploadAttempt = vi.fn(async () => undefined);
    const unavailableStorage = {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      },
    };
    render(
      <OwnMaterialAnswerSheet
        storage={unavailableStorage}
        now={() => new Date("2026-07-22T15:00:00.000Z")}
        createAttemptId={() => "own-attempt-storage-error"}
        uploadAttempt={uploadAttempt}
      />,
    );

    await user.type(screen.getByLabelText("练习名称"), "Local Set");
    const count = screen.getByLabelText("题数");
    await user.clear(count);
    await user.type(count, "1");
    await user.upload(
      screen.getByLabelText(/题目 PDF/u),
      new File(["pdf"], "valid.pdf", { type: "application/pdf" }),
    );
    await user.type(
      screen.getByLabelText("每行一道题；多个可接受答案用 | 分隔"),
      "A",
    );
    await user.type(await screen.findByLabelText("第 1 题答案"), "A");
    await user.click(screen.getByRole("button", { name: "核对答案" }));

    expect(screen.getByLabelText("答对 1 题，共 1 题")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "答案已核对，但本机记录未能保存",
    );
    expect(uploadAttempt).toHaveBeenCalledOnce();
  });
});

const DEFAULT_COUNT_FOR_TEST = 10;
