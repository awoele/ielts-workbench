import { describe, expect, it } from "vitest";

import type { ContentRef } from "../../src/client/study-loop/model";
import {
  STUDY_SESSION_STORAGE_KEY,
  StudySessionStoreError,
  createStudySessionStore,
  type StudyLoopStorage,
} from "../../src/client/study-loop/session-store";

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

const content: ContentRef = {
  contentId: "direct:original-reading-pocket-wetlands-v1",
  kind: "exercise",
  title: "Cooling the Block",
  href: "/practice/direct%3Aoriginal-reading-pocket-wetlands-v1",
};

const fixedClock = () => "2026-07-29T08:00:00.000Z";

describe("StudySessionStore", () => {
  it("keeps an unfinished answer-rich session on one storage instance only", () => {
    const firstStorage = new MemoryStorage();
    const secondStorage = new MemoryStorage();
    const first = createStudySessionStore(firstStorage, fixedClock);
    const second = createStudySessionStore(secondStorage, fixedClock);
    const session = first.start(content);

    first.saveProgress(session.id, {
      answers: { q1: "NOT_GIVEN" },
      notes: "Check the evidence in paragraph C.",
      position: {
        questionId: "q1",
        elapsedSeconds: 90,
        readingPercent: null,
      },
    });

    expect(first.listActive()).toMatchObject([
      {
        content,
        answers: { q1: "NOT_GIVEN" },
        position: { questionId: "q1", elapsedSeconds: 90 },
      },
    ]);
    expect(second.listActive()).toEqual([]);
  });

  it("resumes one active relation and clears it only after completion", () => {
    const storage = new MemoryStorage();
    const store = createStudySessionStore(storage, fixedClock);
    const first = store.start(content);
    const resumed = store.start(content);

    expect(resumed.id).toBe(first.id);
    expect(store.getByContentId(content.contentId)?.id).toBe(first.id);

    const completed = store.complete(first.id);
    expect(completed.status).toBe("completed");
    expect(completed.completedAt).toBe(fixedClock());
    expect(store.listActive()).toEqual([]);

    store.clearCompleted();
    expect(storage.getItem(STUDY_SESSION_STORAGE_KEY)).toBe(
      JSON.stringify({ schema_version: "study-sessions.v1", sessions: [] }),
    );
  });

  it("leaves corrupt or secret-shaped stored data byte-for-byte unchanged", () => {
    const invalidValues = [
      "{broken",
      JSON.stringify({
        schema_version: "study-sessions.v1",
        sessions: [],
        api_key: "must-not-be-accepted",
      }),
    ];

    for (const raw of invalidValues) {
      const storage = new MemoryStorage();
      storage.setItem(STUDY_SESSION_STORAGE_KEY, raw);
      const store = createStudySessionStore(storage, fixedClock);

      expect(() => store.start(content)).toThrowError(StudySessionStoreError);
      expect(storage.getItem(STUDY_SESSION_STORAGE_KEY)).toBe(raw);
    }
  });

  it("rejects edits to a completed session without altering storage", () => {
    const storage = new MemoryStorage();
    const store = createStudySessionStore(storage, fixedClock);
    const completed = store.complete(store.start(content).id);
    const raw = storage.getItem(STUDY_SESSION_STORAGE_KEY);

    expect(() =>
      store.saveProgress(completed.id, {
        answers: {},
        notes: "late edit",
        position: {
          questionId: null,
          elapsedSeconds: 0,
          readingPercent: null,
        },
      }),
    ).toThrowError(StudySessionStoreError);
    expect(storage.getItem(STUDY_SESSION_STORAGE_KEY)).toBe(raw);
  });
});
