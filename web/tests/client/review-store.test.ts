import { describe, expect, it } from "vitest";

import type { MistakeReviewItem } from "../../src/client/study-loop/model";
import {
  REVIEW_ITEMS_STORAGE_KEY,
  ReviewStoreError,
  createReviewStore,
} from "../../src/client/review/review-store";
import type { StudyLoopStorage } from "../../src/client/study-loop/session-store";

class MemoryStorage implements StudyLoopStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const now = "2026-07-29T08:00:00.000Z";
const tomorrow = "2026-07-30T08:00:00.000Z";

function mistake(
  id = "mistake:attempt-01:wetlands-q02",
): MistakeReviewItem {
  return {
    id,
    kind: "mistake",
    title: "Pocket Wetlands · Question 2",
    source: {
      kind: "attempt-question",
      attemptId: "attempt-01",
      contentId: "direct:original-reading-pocket-wetlands-v1",
      questionId: "wetlands-q02",
      questionNumber: 2,
      taskType: "true_false_not_given",
    },
    dueAt: tomorrow,
    createdAt: now,
    updatedAt: now,
    status: "scheduled",
    prompt: "Pocket wetlands never require irrigation.",
    expectedAnswers: ["FALSE"],
    explanation: "The passage says irrigation is sometimes required.",
    evidence: "Paragraph B states that irrigation may be needed in summer.",
    errorType: "",
    improvementAction: "",
  };
}

describe("ReviewStore", () => {
  it("upserts deterministic IDs once and preserves learner-authored notes", () => {
    const storage = new MemoryStorage();
    const store = createReviewStore(storage, () => now);
    const item = mistake();

    store.upsertMistakes([item]);
    store.updateMistakeNotes(item.id, {
      errorType: "Ignored the qualifier",
      improvementAction: "Underline frequency words before deciding.",
    });
    const rawAfterNotes = storage.getItem(REVIEW_ITEMS_STORAGE_KEY);

    const repeated = store.upsertMistakes([
      {
        ...item,
        prompt: "A later duplicate must not replace the saved review item.",
      },
    ]);

    expect(repeated).toHaveLength(1);
    expect(repeated[0]).toMatchObject({
      prompt: item.prompt,
      errorType: "Ignored the qualifier",
      improvementAction: "Underline frequency words before deciding.",
    });
    expect(storage.getItem(REVIEW_ITEMS_STORAGE_KEY)).toBe(rawAfterNotes);
  });

  it("completes a correct redo and schedules an incorrect redo one day later", () => {
    const store = createReviewStore(new MemoryStorage(), () => now);
    const first = mistake();
    const second = mistake("mistake:attempt-02:wetlands-q03");
    store.upsertMistakes([first, second]);

    expect(store.recordMistakeRedo(first.id, true, now)).toMatchObject({
      status: "completed",
      dueAt: null,
      updatedAt: now,
    });
    expect(store.recordMistakeRedo(second.id, false, now)).toMatchObject({
      status: "scheduled",
      dueAt: tomorrow,
      updatedAt: now,
    });
  });

  it("rejects malformed or unknown stored fields without overwriting them", () => {
    const invalidValues = [
      "{broken",
      JSON.stringify({
        schema_version: "review-items.v1",
        mistakes: [],
        access_token: "must-not-be-accepted",
      }),
    ];

    for (const raw of invalidValues) {
      const storage = new MemoryStorage();
      storage.setItem(REVIEW_ITEMS_STORAGE_KEY, raw);
      const store = createReviewStore(storage, () => now);

      expect(() => store.upsertMistakes([mistake()])).toThrowError(
        ReviewStoreError,
      );
      expect(storage.getItem(REVIEW_ITEMS_STORAGE_KEY)).toBe(raw);
    }
  });

  it("rejects private answer, draft, file, and token payload fields", () => {
    const storage = new MemoryStorage();
    const store = createReviewStore(storage, () => now);
    const privatePayload = {
      ...mistake(),
      learner_response: "TRUE",
      answers: { "wetlands-q02": "TRUE" },
      draft: "private working notes",
      file_payload: "data:application/pdf;base64,private",
      access_token: "secret",
    } as unknown as MistakeReviewItem;

    expect(() => store.upsertMistakes([privatePayload])).toThrowError(
      ReviewStoreError,
    );
    expect(storage.getItem(REVIEW_ITEMS_STORAGE_KEY)).toBeNull();

    store.upsertMistakes([mistake()]);
    const serialized = storage.getItem(REVIEW_ITEMS_STORAGE_KEY) ?? "";
    expect(serialized).not.toContain("learner_response");
    expect(serialized).not.toContain('"answers"');
    expect(serialized).not.toContain('"draft"');
    expect(serialized).not.toContain("file_payload");
    expect(serialized).not.toContain("access_token");
  });
});
