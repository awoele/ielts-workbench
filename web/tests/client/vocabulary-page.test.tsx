import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  VocabularyPage,
  readVocabularyFile,
} from "../../src/client/pages/VocabularyPage";
import {
  createVocabularyWorkspaceStore,
  type VocabularyCardInput,
} from "../../src/client/vocabulary/workspace";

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
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VocabularyPage", () => {
  it("turns a conservative level and pasted material into reviewable local cards", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const extractor = vi.fn(async () => ({
      schema_version: "vocabulary-extraction.v1" as const,
      extractor: "IELTS Vocabulary Extractor",
      model: "gemini-3.6-flash",
      baseline_band: 6,
      items: [
        {
          kind: "phrase" as const,
          target: "make a tangible difference",
          meaning_en: "to create a clear and measurable improvement",
          meaning_zh: "产生切实影响",
          source_excerpt:
            "Small changes can make a tangible difference to urban heat.",
          example: "Better insulation can make a tangible difference.",
          collocations: ["tangible benefit", "tangible improvement"],
          common_confusion: "Tangible means clearly perceptible, not merely large.",
          recall_prompt: "Use the phrase to describe a practical policy change.",
        },
      ],
    }));

    render(<VocabularyPage storage={storage} extractor={extractor} />);

    expect(screen.getByRole("heading", { name: "词汇" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "AI 摘录" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByText("个人词汇工作台")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "复习" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "修改" }));
    await user.selectOptions(screen.getByLabelText("成绩依据"), "ielts");
    await user.type(screen.getByLabelText("当前 IELTS 分数"), "6.5");
    await user.click(screen.getByRole("button", { name: "保存学习基线" }));
    expect(screen.getByRole("status")).toHaveTextContent("已保存");
    expect(screen.queryByLabelText("成绩依据")).not.toBeInTheDocument();

    const source =
      "Small changes can make a tangible difference to urban heat. Researchers found that reflective roofs also reduced indoor temperatures during the hottest weeks.";
    fireEvent.change(screen.getByLabelText("材料名称"), {
      target: { value: "Urban heat" },
    });
    fireEvent.change(screen.getByLabelText("正文"), {
      target: { value: source },
    });
    await user.click(
      screen.getByRole("button", { name: "AI 摘录并保存卡片" }),
    );

    await waitFor(() => expect(extractor).toHaveBeenCalledOnce());
    expect(extractor).toHaveBeenCalledWith(
      expect.objectContaining({
        baseline_band: 6,
        material_title: "Urban heat",
        text: source,
        max_items: 10,
      }),
    );
    expect(
      await screen.findByRole("tab", { name: /复习/u }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /复习/u })).toHaveFocus();
    expect(
      screen.getByText("已保存 1 张新卡片", {
        selector: ".visually-hidden span",
      }),
    ).toBeInTheDocument();

    const saved = createVocabularyWorkspaceStore(storage).load();
    expect(saved.materials).toHaveLength(1);
    expect(saved.cards).toHaveLength(1);
    expect(saved.cards[0]?.origin).toBe("ai");

    await user.click(
      screen.getByRole("button", {
        name: "查看卡片释义：make a tangible difference",
      }),
    );
    expect(
      screen.getByText("to create a clear and measurable improvement"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "记住了" }));

    const reviewed = createVocabularyWorkspaceStore(storage).load();
    expect(reviewed.cards[0]).toMatchObject({
      state: "known",
      review_count: 1,
      successful_reviews: 1,
    });
    expect(reviewed.review_events).toHaveLength(1);
    expect(reviewed.review_events[0]).toMatchObject({
      outcome: "remembered",
      card_id: reviewed.cards[0]?.id,
    });
    expect(screen.getByText("本次到期已完成")).toBeInTheDocument();
  });

  it("lets the learner add a missed item manually", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    render(
      <VocabularyPage
        storage={storage}
        extractor={vi.fn(async () => {
          throw new Error("not used");
        })}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "管理" }));
    await user.click(screen.getByText("手动添加漏网内容"));
    fireEvent.change(screen.getByLabelText("卡片正面"), {
      target: { value: "on balance" },
    });
    fireEvent.change(screen.getByLabelText("英文释义"), {
      target: { value: "after considering all sides" },
    });
    await user.click(screen.getByRole("button", { name: "添加卡片" }));

    expect(
      await screen.findAllByRole("heading", { name: "on balance" }),
    ).toHaveLength(1);
    expect(createVocabularyWorkspaceStore(storage).load().cards[0]).toMatchObject({
      target: "on balance",
      origin: "manual",
      state: "new",
    });
  });

  it("keeps the material locally when the AI provider is unavailable", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const extractor = vi.fn(async () => {
      throw new Error("AI 摘录额度已用完，请更新可用密钥后重试。");
    });
    render(<VocabularyPage storage={storage} extractor={extractor} />);

    const source =
      "A reliable learning workflow should preserve the source material even when a remote model is temporarily unavailable, so that the learner can continue working manually.";
    fireEvent.change(screen.getByLabelText("材料名称"), {
      target: { value: "Resilient workflow" },
    });
    fireEvent.change(screen.getByLabelText("正文"), {
      target: { value: source },
    });
    await user.click(
      screen.getByRole("button", { name: "AI 摘录并保存卡片" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "材料已保存",
    );
    expect(createVocabularyWorkspaceStore(storage).load()).toMatchObject({
      materials: [{ title: "Resilient workflow", text: source }],
      cards: [],
    });

    await user.click(
      screen.getByRole("button", { name: "AI 摘录并保存卡片" }),
    );
    await waitFor(() => expect(extractor).toHaveBeenCalledTimes(2));
    expect(createVocabularyWorkspaceStore(storage).load().materials).toHaveLength(1);
  });

  it("shows only due cards and schedules again from the review buttons", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const store = createVocabularyWorkspaceStore(storage);
    const cards: VocabularyCardInput[] = [
      {
        kind: "word",
        target: "due now",
        origin: "manual",
      },
      {
        kind: "word",
        target: "future card",
        origin: "manual",
      },
    ];
    const seeded = store.addCards(cards);
    store.save({
      ...seeded,
      cards: seeded.cards.map((card) => ({
        ...card,
        due_at:
          card.target === "due now"
            ? "2026-07-28T00:00:00.000Z"
            : "2099-01-01T00:00:00.000Z",
      })),
    });

    render(
      <VocabularyPage
        storage={storage}
        extractor={vi.fn(async () => {
          throw new Error("not used");
        })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "查看卡片释义：due now" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "查看卡片释义：future card" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "查看卡片释义：due now" }),
    );
    await user.click(screen.getByRole("button", { name: "还没记住" }));

    const reviewed = store.load();
    expect(reviewed.cards.find((card) => card.target === "due now")).toMatchObject({
      state: "learning",
      successful_reviews: 0,
    });
    expect(reviewed.review_events).toHaveLength(1);
    expect(reviewed.review_events[0]).toMatchObject({ outcome: "again" });
    expect(
      Date.parse(reviewed.review_events[0]!.next_due_at) -
        Date.parse(reviewed.review_events[0]!.reviewed_at),
    ).toBe(10 * 60 * 1_000);
    expect(screen.getByText("本次到期已完成")).toBeInTheDocument();
  });

  it("separates review, AI extraction, and management into accessible tabs", async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    render(
      <VocabularyPage
        storage={storage}
        extractor={vi.fn(async () => {
          throw new Error("not used");
        })}
      />,
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "复习",
      "AI 摘录",
      "管理",
    ]);
    expect(screen.getByRole("tabpanel", { name: "AI 摘录" })).toContainElement(
      screen.getByLabelText("正文"),
    );

    await user.click(screen.getByRole("tab", { name: "AI 摘录" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "管理" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "管理" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tabpanel", { name: "管理" })).toContainElement(
      screen.getByText("手动添加漏网内容"),
    );
  });

  it("opens on review when saved cards already exist", () => {
    const storage = new MemoryStorage();
    createVocabularyWorkspaceStore(storage).addCards({
      kind: "word",
      target: "retention",
      origin: "manual",
    });

    render(
      <VocabularyPage
        storage={storage}
        extractor={vi.fn(async () => {
          throw new Error("not used");
        })}
      />,
    );

    expect(screen.getByRole("tab", { name: /复习/u })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tabpanel", { name: /复习/u })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "查看卡片释义：retention" }),
    ).toBeVisible();
  });
});

describe("readVocabularyFile", () => {
  it("accepts UTF-8 txt and md files, normalizes newlines, and rejects other formats", async () => {
    const txt = new File(
      ["\uFEFFFirst line.\r\nThis is enough English text to create a useful learning material."],
      "notes.txt",
      { type: "text/plain" },
    );
    await expect(readVocabularyFile(txt)).resolves.toEqual({
      fileName: "notes.txt",
      sourceType: "txt",
      text: "First line.\nThis is enough English text to create a useful learning material.",
    });

    const pdf = new File(["not a text exercise"], "notes.pdf", {
      type: "application/pdf",
    });
    await expect(readVocabularyFile(pdf)).rejects.toThrow(
      "只支持 .txt 或 .md 文本文件",
    );
  });
});
