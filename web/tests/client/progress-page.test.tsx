import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ProgressPage,
  formatProgressAccuracy,
  summarizeDevicePracticeRecords,
} from "../../src/client/pages/ProgressPage";
import {
  createDevicePracticeRecordStore,
  type DevicePracticeRecord,
} from "../../src/client/practice/device-records";

class MemoryStorage implements Storage {
  protected readonly values = new Map<string, string>();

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

class RemoveFailingStorage extends MemoryStorage {
  removeItem(): void {
    throw new DOMException("Storage removal blocked", "SecurityError");
  }
}

function practiceRecord({
  practiceId,
  attemptId,
  submittedAt,
  correct,
  total,
}: {
  practiceId: string;
  attemptId: string;
  submittedAt: string;
  correct: number;
  total: number;
}): DevicePracticeRecord {
  return {
    practice_id: practiceId,
    attempt_id: attemptId,
    submitted_at: submittedAt,
    answers: Object.fromEntries(
      Array.from({ length: total }, (_, index) => [`q${index + 1}`, "A"]),
    ),
    question_results: Array.from({ length: total }, (_, index) => ({
      question_id: `q${index + 1}`,
      correct: index < correct,
    })),
    correct,
    total,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("device progress summary", () => {
  it("aggregates only record evidence and handles attempts with no scored questions", () => {
    const records = [
      practiceRecord({
        practiceId: "practice-old",
        attemptId: "attempt-old",
        submittedAt: "2026-07-20T08:00:00.000Z",
        correct: 3,
        total: 5,
      }),
      practiceRecord({
        practiceId: "practice-new",
        attemptId: "attempt-new",
        submittedAt: "2026-07-22T08:00:00.000Z",
        correct: 4,
        total: 5,
      }),
    ];

    expect(summarizeDevicePracticeRecords(records)).toEqual({
      attempts: 2,
      correct: 7,
      total: 10,
      accuracy: 70,
      latestSubmittedAt: "2026-07-22T08:00:00.000Z",
    });
    expect(
      summarizeDevicePracticeRecords([
        practiceRecord({
          practiceId: "unscored",
          attemptId: "attempt-unscored",
          submittedAt: "2026-07-22T09:00:00.000Z",
          correct: 0,
          total: 0,
        }),
      ]).accuracy,
    ).toBeNull();
    expect(formatProgressAccuracy(null)).toBe("—");
    expect(formatProgressAccuracy(66.666)).toBe("66.7%");
  });
});

describe("ProgressPage", () => {
  it("shows real device totals, API-enriched titles, and newest attempts first", async () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);
    records.save(
      practiceRecord({
        practiceId: "original-reading-pocket-wetlands-v1",
        attemptId: "attempt-old",
        submittedAt: "2026-07-20T08:00:00.000Z",
        correct: 3,
        total: 5,
      }),
    );
    records.save(
      practiceRecord({
        practiceId: "practice-new",
        attemptId: "attempt-new",
        submittedAt: "2026-07-22T08:00:00.000Z",
        correct: 4,
        total: 5,
      }),
    );
    const loadTitles = vi.fn(async () => ({
      "original-reading-pocket-wetlands-v1": "Cooling the Block",
      "practice-new": "Latest reading check",
    }));

    const { container } = render(
      <ProgressPage storage={storage} loadPracticeTitles={loadTitles} />,
    );

    expect(screen.getByLabelText("练习次数 2")).toHaveTextContent("2");
    expect(screen.getByLabelText("累计答对 7 题，共 10 题")).toHaveTextContent(
      "7 / 10",
    );
    expect(screen.getByLabelText("客观正确率 70%")).toHaveTextContent("70%");
    expect(
      container.querySelectorAll('time[datetime="2026-07-22T08:00:00.000Z"]')
        .length,
    ).toBeGreaterThanOrEqual(1);

    expect(await screen.findByRole("heading", { name: "Latest reading check" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cooling the Block" })).toBeVisible();
    const attempts = container.querySelectorAll(".progress-attempts > li");
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toHaveTextContent("Latest reading check");
    expect(attempts[0]).toHaveTextContent("4 / 5");
    expect(attempts[1]).toHaveTextContent("Cooling the Block");
    expect(loadTitles).toHaveBeenCalledOnce();
  });

  it("uses an honest empty state and skips title loading without records", () => {
    const loadTitles = vi.fn(async () => ({}));
    render(
      <ProgressPage
        storage={new MemoryStorage()}
        loadPracticeTitles={loadTitles}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "本设备还没有作答记录",
    );
    expect(screen.getByLabelText("练习次数 0")).toBeInTheDocument();
    expect(screen.getByLabelText("客观正确率 —")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "清除本机记录" }),
    ).not.toBeInTheDocument();
    expect(loadTitles).not.toHaveBeenCalled();
  });

  it("silently falls back to local labels when title enrichment fails", async () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);
    records.save(
      practiceRecord({
        practiceId: "own-material-abc123",
        attemptId: "attempt-own",
        submittedAt: "2026-07-22T08:00:00.000Z",
        correct: 1,
        total: 2,
      }),
    );
    records.save(
      practiceRecord({
        practiceId: "unknown-practice-v1",
        attemptId: "attempt-unknown",
        submittedAt: "2026-07-21T08:00:00.000Z",
        correct: 2,
        total: 2,
      }),
    );
    const loadTitles = vi.fn(async () => {
      throw new TypeError("offline");
    });

    render(<ProgressPage storage={storage} loadPracticeTitles={loadTitles} />);

    expect(screen.getByRole("heading", { name: "自有材料练习" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "练习记录" })).toBeVisible();
    expect(screen.getByText("own-material-abc123")).toBeVisible();
    expect(screen.getByText("unknown-practice-v1")).toBeVisible();
    await waitFor(() => expect(loadTitles).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a long device history compact by showing the 20 newest attempts", () => {
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);
    for (let index = 0; index < 25; index += 1) {
      records.save(
        practiceRecord({
          practiceId: `practice-${index}`,
          attemptId: `attempt-${index}`,
          submittedAt: new Date(Date.UTC(2026, 6, 1, 0, index)).toISOString(),
          correct: 1,
          total: 2,
        }),
      );
    }

    const { container } = render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
      />,
    );

    expect(screen.getByLabelText("练习次数 25")).toBeInTheDocument();
    expect(screen.getByText("显示 20 / 25")).toBeInTheDocument();
    expect(container.querySelectorAll(".progress-attempts > li")).toHaveLength(
      20,
    );
    expect(container.querySelector(".progress-attempts > li")).toHaveTextContent(
      "practice-24",
    );
  });

  it("requires explicit confirmation before clearing device records", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const records = createDevicePracticeRecordStore(storage);
    for (let index = 0; index < 2; index += 1) {
      records.save(
        practiceRecord({
          practiceId: `practice-${index}`,
          attemptId: `attempt-${index}`,
          submittedAt: `2026-07-2${index}T08:00:00.000Z`,
          correct: 1,
          total: 2,
        }),
      );
    }
    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
      />,
    );

    const clearTrigger = screen.getByRole("button", {
      name: "清除本机记录",
    });
    await user.click(clearTrigger);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("将永久删除当前浏览器中的 2 次练习记录");
    expect(records.list()).toHaveLength(2);
    const confirm = within(dialog).getByRole("button", {
      name: "确认清除 2 次记录",
    });
    await waitFor(() => expect(confirm).toHaveFocus());

    await user.click(within(dialog).getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(records.list()).toHaveLength(2);
    const restoredClearTrigger = screen.getByRole("button", {
      name: "清除本机记录",
    });
    await waitFor(() => expect(restoredClearTrigger).toHaveFocus());

    await user.click(restoredClearTrigger);
    await user.click(
      screen.getByRole("button", { name: "确认清除 2 次记录" }),
    );

    expect(records.list()).toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "本设备还没有作答记录",
    );
  });

  it("keeps visible records and reports a failed storage clear", async () => {
    const user = userEvent.setup();
    const storage = new RemoveFailingStorage();
    const records = createDevicePracticeRecordStore(storage);
    records.save(
      practiceRecord({
        practiceId: "practice-one",
        attemptId: "attempt-one",
        submittedAt: "2026-07-22T08:00:00.000Z",
        correct: 1,
        total: 1,
      }),
    );
    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "清除本机记录" }),
    );
    await user.click(
      screen.getByRole("button", { name: "确认清除 1 次记录" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "本机记录未能清除",
    );
    expect(records.list()).toHaveLength(1);
    expect(screen.getByLabelText("练习次数 1")).toBeInTheDocument();
  });
});
