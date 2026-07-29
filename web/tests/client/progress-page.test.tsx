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
import { ReviewHistoryPage } from "../../src/client/pages/review/ReviewHistoryPage";
import {
  createDevicePracticeRecordStore,
  DEVICE_PRACTICE_RECORDS_STORAGE_KEY,
  type DevicePracticeRecord,
} from "../../src/client/practice/device-records";
import type { ProgressResponse } from "../../src/shared/attempts";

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

class ReadFailingStorage extends MemoryStorage {
  getItem(): string | null {
    throw new DOMException("Storage read blocked", "SecurityError");
  }

  setItem(): void {
    throw new DOMException("Storage write blocked", "SecurityError");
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

function progressResponse(
  recentAttempts: ProgressResponse["recent_attempts"] = [],
): ProgressResponse {
  const correct = recentAttempts.reduce(
    (total, attempt) => total + attempt.correct,
    0,
  );
  const questionTotal = recentAttempts.reduce(
    (total, attempt) => total + attempt.total,
    0,
  );
  return {
    schema_version: "progress.v1",
    summary: {
      attempt_count: recentAttempts.length,
      correct,
      total: questionTotal,
      accuracy_percent:
        questionTotal === 0 ? 0 : (correct / questionTotal) * 100,
    },
    recent_attempts: recentAttempts,
    sync_sequence:
      recentAttempts.reduce(
        (latest, attempt) => Math.max(latest, attempt.server_sequence),
        0,
      ),
    history_truncated: false,
    coach: {
      conclusion:
        recentAttempts.length === 0 ? "先完成一次练习。" : "已有可用证据。",
      evidence: [],
      priorities: [],
      next_session: null,
    },
  };
}

function cloudAttempt(
  overrides: Partial<ProgressResponse["recent_attempts"][number]> = {},
): ProgressResponse["recent_attempts"][number] {
  return {
    attempt_id: "attempt-cloud",
    practice_id: "practice-cloud",
    title: "Cloud reading check",
    skill: "reading",
    marking_mode: "server_marked",
    submitted_at: "2026-07-29T08:00:00.000Z",
    received_at: "2026-07-29T08:00:01.000Z",
    server_sequence: 1,
    correct: 1,
    total: 1,
    question_results: [
      {
        question_id: "q1",
        task_type: "multiple_choice",
        correct: true,
      },
    ],
    ...overrides,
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
  it("is only a compatibility export of the shared Review history page", () => {
    expect(ProgressPage).toBe(ReviewHistoryPage);
  });

  it("merges the private cloud ledger and renders one evidence-backed coach report", async () => {
    const storage = new MemoryStorage();
    const store = createDevicePracticeRecordStore(storage);
    const local = practiceRecord({
      practiceId: "practice-local",
      attemptId: "attempt-local",
      submittedAt: "2026-07-28T08:00:00.000Z",
      correct: 1,
      total: 2,
    });
    const remote: DevicePracticeRecord = {
      ...practiceRecord({
        practiceId: "practice-remote",
        attemptId: "attempt-remote",
        submittedAt: "2026-07-29T08:00:00.000Z",
        correct: 2,
        total: 2,
      }),
      title: "Remote reading check",
      skill: "reading",
      marking_mode: "server_marked",
      received_at: "2026-07-29T08:00:01.000Z",
      server_sequence: 2,
    };
    store.save(local);
    const syncAttempts = vi.fn(async () => ({
      records: [remote, local],
      syncSequence: 2,
    }));
    const progress: ProgressResponse = {
      schema_version: "progress.v1",
      summary: {
        attempt_count: 2,
        correct: 3,
        total: 4,
        accuracy_percent: 75,
      },
      recent_attempts: [
        {
          attempt_id: "attempt-remote",
          practice_id: "practice-remote",
          title: "Remote reading check",
          skill: "reading",
          marking_mode: "server_marked",
          submitted_at: "2026-07-29T08:00:00.000Z",
          received_at: "2026-07-29T08:00:01.000Z",
          server_sequence: 2,
          correct: 2,
          total: 2,
          question_results: [
            { question_id: "q1", task_type: "multiple_choice", correct: true },
            { question_id: "q2", task_type: "multiple_choice", correct: true },
          ],
        },
      ],
      sync_sequence: 2,
      history_truncated: false,
      coach: {
        conclusion: "阅读证据开始稳定积累。",
        evidence: ["最近两次练习共答对 3 / 4 题。"],
        priorities: ["复盘未答对题目的定位依据。"],
        next_session: {
          practice_id: "original-reading-pocket-wetlands-v1",
          title: "Pocket wetlands above the city",
          duration_minutes: 20,
          completion_condition: "提交后复盘全部错题。",
        },
      },
    };
    const loadCloudProgress = vi.fn(async () => progress);

    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
        syncAttempts={syncAttempts}
        loadCloudProgress={loadCloudProgress}
      />,
    );

    expect(screen.getByText("正在合并本机缓存与私有云记录。")).toBeVisible();
    expect(
      await screen.findByText("私有云记录已确认，可在已登录设备间合并。"),
    ).toBeVisible();
    expect(screen.getByLabelText("练习次数 2")).toBeVisible();
    expect(screen.getByLabelText("累计正确率 75%")).toBeVisible();
    expect(screen.getByRole("heading", { name: "学习教练" })).toBeVisible();
    expect(screen.getByText("阅读证据开始稳定积累。")).toBeVisible();
    expect(screen.getByText("最近两次练习共答对 3 / 4 题。")).toBeVisible();
    expect(screen.getByText("复盘未答对题目的定位依据。")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Pocket wetlands above the city" }),
    ).toHaveAttribute(
      "href",
      "/practice/direct%3Aoriginal-reading-pocket-wetlands-v1",
    );
    expect(store.list().map((record) => record.attempt_id)).toEqual([
      "attempt-remote",
      "attempt-local",
    ]);
    expect(syncAttempts).toHaveBeenCalledWith(
      [expect.objectContaining({ attempt_id: "attempt-local" })],
      expect.any(AbortSignal),
    );
  });

  it("keeps local evidence visible when cloud synchronization is offline", async () => {
    const storage = new MemoryStorage();
    createDevicePracticeRecordStore(storage).save(
      practiceRecord({
        practiceId: "practice-offline",
        attemptId: "attempt-offline",
        submittedAt: "2026-07-29T08:00:00.000Z",
        correct: 1,
        total: 2,
      }),
    );
    const loadCloudProgress = vi.fn(async () => {
      throw new Error("must not run");
    });

    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
        syncAttempts={async () => {
          throw new TypeError("offline");
        }}
        loadCloudProgress={loadCloudProgress}
      />,
    );

    expect(
      await screen.findByText(
        "网络不可用，当前显示本机缓存；恢复联网后会自动重试。",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("练习次数 1")).toBeVisible();
    expect(
      screen.getByText("云端证据暂不可用，先保留本机记录，不据此判断薄弱项。"),
    ).toBeVisible();
    expect(loadCloudProgress).toHaveBeenCalledOnce();
  });

  it("still renders cloud history when local import and browser storage fail", async () => {
    const remote = cloudAttempt();
    const syncAttempts = vi.fn(async () => {
      throw new Error("local import failed");
    });

    render(
      <ProgressPage
        storage={new ReadFailingStorage()}
        loadPracticeTitles={async () => ({})}
        syncAttempts={syncAttempts}
        loadCloudProgress={async () => progressResponse([remote])}
      />,
    );

    expect(
      await screen.findByText("私有云记录已确认，可在已登录设备间合并。"),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cloud reading check" })).toBeVisible();
    expect(screen.getByText("云端记录已读取；本机待同步记录会在下次重试。")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "清除本机缓存" }),
    ).not.toBeInTheDocument();
  });

  it("never truncates unsynced local history when import fails", async () => {
    const storage = new MemoryStorage();
    const store = createDevicePracticeRecordStore(storage);
    for (let index = 0; index < 200; index += 1) {
      store.save(
        practiceRecord({
          practiceId: `local-${index}`,
          attemptId: `local-attempt-${index}`,
          submittedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
          correct: 1,
          total: 1,
        }),
      );
    }
    const originalCache = storage.getItem(
      DEVICE_PRACTICE_RECORDS_STORAGE_KEY,
    );

    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
        syncAttempts={async () => {
          throw new Error("import unavailable");
        }}
        loadCloudProgress={async () =>
          progressResponse([
            cloudAttempt({
              attempt_id: "cloud-only",
              server_sequence: 500,
            }),
          ])
        }
      />,
    );

    expect(
      await screen.findByText("云端记录已读取；本机待同步记录会在下次重试。"),
    ).toBeVisible();
    expect(storage.getItem(DEVICE_PRACTICE_RECORDS_STORAGE_KEY)).toBe(
      originalCache,
    );
    expect(store.list()).toHaveLength(200);
    expect(store.get("local-attempt-0")).not.toBeNull();
  });

  it("does not announce an empty history while the first cloud read is pending", async () => {
    let resolveProgress: ((value: ProgressResponse) => void) | undefined;
    const pendingProgress = new Promise<ProgressResponse>((resolve) => {
      resolveProgress = resolve;
    });

    render(
      <ProgressPage
        storage={new MemoryStorage()}
        loadPracticeTitles={async () => ({})}
        syncAttempts={async () => ({ records: [], syncSequence: 0 })}
        loadCloudProgress={() => pendingProgress}
      />,
    );

    expect(screen.queryByText("还没有作答记录")).not.toBeInTheDocument();
    resolveProgress?.(progressResponse());
    expect(await screen.findByText("还没有作答记录")).toBeVisible();
  });

  it("retries cloud synchronization when the browser returns online", async () => {
    const syncAttempts = vi.fn(async () => {
      throw new TypeError("offline");
    });
    const loadCloudProgress = vi
      .fn<() => Promise<ProgressResponse>>()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue(progressResponse());

    render(
      <ProgressPage
        storage={new MemoryStorage()}
        loadPracticeTitles={async () => ({})}
        syncAttempts={syncAttempts}
        loadCloudProgress={loadCloudProgress}
      />,
    );

    expect(
      await screen.findByText(
        "网络不可用，当前显示本机缓存；恢复联网后会自动重试。",
      ),
    ).toBeVisible();
    window.dispatchEvent(new Event("online"));
    expect(
      await screen.findByText("私有云记录已确认，可在已登录设备间合并。"),
    ).toBeVisible();
    expect(loadCloudProgress).toHaveBeenCalledTimes(2);
  });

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
    expect(screen.getByLabelText("累计正确率 70%")).toHaveTextContent("70%");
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

  it("uses an honest empty state after cloud synchronization settles", async () => {
    const loadTitles = vi.fn(async () => ({}));
    render(
      <ProgressPage
        storage={new MemoryStorage()}
        loadPracticeTitles={loadTitles}
      />,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "还没有作答记录",
    );
    expect(screen.getByLabelText("练习次数 0")).toBeInTheDocument();
    expect(screen.getByLabelText("累计正确率 —")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "清除本机缓存" }),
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
      name: "清除本机缓存",
    });
    await user.click(clearTrigger);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("当前浏览器缓存的 2 次练习记录");
    expect(dialog).toHaveTextContent("私有云记录仍会保留");
    expect(records.list()).toHaveLength(2);
    const confirm = within(dialog).getByRole("button", {
      name: "确认清除本机缓存",
    });
    await waitFor(() => expect(confirm).toHaveFocus());

    await user.click(within(dialog).getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(records.list()).toHaveLength(2);
    const restoredClearTrigger = screen.getByRole("button", {
      name: "清除本机缓存",
    });
    await waitFor(() => expect(restoredClearTrigger).toHaveFocus());

    await user.click(restoredClearTrigger);
    await user.click(
      screen.getByRole("button", { name: "确认清除本机缓存" }),
    );

    expect(records.list()).toEqual([]);
    expect(screen.getByText("还没有作答记录")).toBeVisible();
  });

  it("finishes cache clearing even when the initial synchronization is pending", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    createDevicePracticeRecordStore(storage).save(
      practiceRecord({
        practiceId: "practice-pending",
        attemptId: "attempt-pending",
        submittedAt: "2026-07-29T08:00:00.000Z",
        correct: 1,
        total: 1,
      }),
    );
    let resolveSync:
      | ((value: { records: DevicePracticeRecord[]; syncSequence: number }) => void)
      | undefined;
    const pendingSync = new Promise<{
      records: DevicePracticeRecord[];
      syncSequence: number;
    }>((resolve) => {
      resolveSync = resolve;
    });

    render(
      <ProgressPage
        storage={storage}
        loadPracticeTitles={async () => ({})}
        syncAttempts={() => pendingSync}
        loadCloudProgress={async () => progressResponse()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "清除本机缓存" }),
    );
    await user.click(
      screen.getByRole("button", { name: "确认清除本机缓存" }),
    );

    expect(screen.getByText("本机缓存已清除，云端记录未删除。")).toBeVisible();
    expect(screen.queryByText("正在合并本机缓存与私有云记录。")).not.toBeInTheDocument();
    resolveSync?.({ records: [], syncSequence: 0 });
    await Promise.resolve();
    expect(screen.queryByText("正在合并本机缓存与私有云记录。")).not.toBeInTheDocument();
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
      screen.getByRole("button", { name: "清除本机缓存" }),
    );
    await user.click(
      screen.getByRole("button", { name: "确认清除本机缓存" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "本机缓存未能清除",
    );
    expect(records.list()).toHaveLength(1);
    expect(screen.getByLabelText("练习次数 1")).toBeInTheDocument();
  });
});
