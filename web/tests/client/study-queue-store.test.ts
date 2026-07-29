import { describe, expect, it } from "vitest";

import {
  QueueStoreError,
  STUDY_QUEUE_STORAGE_KEY,
  createQueueStore,
} from "../../src/client/study-loop/queue-store";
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

const fixedClock = () => "2026-07-29T08:00:00.000Z";

describe("QueueStore", () => {
  it("deduplicates queue relations and preserves insertion order", () => {
    const queue = createQueueStore(new MemoryStorage(), fixedClock);

    queue.enqueue("direct:first");
    queue.enqueue("direct:second");
    queue.enqueue("direct:first");

    expect(queue.list().map((item) => item.contentId)).toEqual([
      "direct:first",
      "direct:second",
    ]);
    expect(queue.list().map((item) => item.position)).toEqual([0, 1]);
  });

  it("removes and dequeues without leaving gaps", () => {
    const queue = createQueueStore(new MemoryStorage(), fixedClock);
    queue.enqueue("direct:first");
    queue.enqueue("direct:second");
    queue.enqueue("direct:third");

    expect(queue.remove("direct:second").map((item) => item.position)).toEqual([
      0, 1,
    ]);
    expect(queue.dequeueFirst()?.contentId).toBe("direct:first");
    expect(queue.list()).toMatchObject([
      { contentId: "direct:third", position: 0 },
    ]);
  });

  it("keeps queues isolated between storage instances", () => {
    const first = createQueueStore(new MemoryStorage(), fixedClock);
    const second = createQueueStore(new MemoryStorage(), fixedClock);

    first.enqueue("direct:first");

    expect(first.list()).toHaveLength(1);
    expect(second.list()).toEqual([]);
  });

  it("preserves invalid envelopes byte-for-byte when a mutator is called", () => {
    const invalidValues = [
      "not-json",
      JSON.stringify({
        schema_version: "study-queue.v1",
        items: [],
        private_key: "must-not-be-accepted",
      }),
    ];

    for (const raw of invalidValues) {
      const storage = new MemoryStorage();
      storage.setItem(STUDY_QUEUE_STORAGE_KEY, raw);
      const queue = createQueueStore(storage, fixedClock);

      expect(() => queue.enqueue("direct:first")).toThrowError(QueueStoreError);
      expect(storage.getItem(STUDY_QUEUE_STORAGE_KEY)).toBe(raw);
    }
  });
});
