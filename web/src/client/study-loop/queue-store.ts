import { z } from "zod";

import type { QueueItem } from "./model";
import type { StudyLoopStorage } from "./session-store";

export const STUDY_QUEUE_STORAGE_KEY = "ielts-workbench.study-queue.v1";

export type QueueStoreErrorCode =
  | "invalid_storage"
  | "invalid_input"
  | "write_failed";

export class QueueStoreError extends Error {
  constructor(
    readonly code: QueueStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "QueueStoreError";
  }
}

export interface QueueStore {
  list(): QueueItem[];
  enqueue(contentId: string): QueueItem;
  remove(contentId: string): QueueItem[];
  dequeueFirst(): QueueItem | null;
}

const QueueItemSchema = z
  .object({
    id: z.string().min(1).max(128),
    contentId: z.string().trim().min(1).max(512),
    enqueuedAt: z.iso.datetime(),
    position: z.number().int().nonnegative(),
  })
  .strict();

const QueueEnvelopeSchema = z
  .object({
    schema_version: z.literal("study-queue.v1"),
    items: z.array(QueueItemSchema).max(5_000),
  })
  .strict()
  .superRefine((envelope, context) => {
    const contentIds = new Set<string>();
    const positions = new Set<number>();
    for (const [index, item] of envelope.items.entries()) {
      if (contentIds.has(item.contentId)) {
        context.addIssue({
          code: "custom",
          message: "Queue content IDs must be unique.",
          path: ["items", index, "contentId"],
        });
      }
      if (positions.has(item.position)) {
        context.addIssue({
          code: "custom",
          message: "Queue positions must be unique.",
          path: ["items", index, "position"],
        });
      }
      contentIds.add(item.contentId);
      positions.add(item.position);
    }
  });

type QueueEnvelope = z.infer<typeof QueueEnvelopeSchema>;

function defaultClock(): string {
  return new Date().toISOString();
}

function defaultStorage(): StudyLoopStorage {
  if (typeof window === "undefined") {
    throw new QueueStoreError("invalid_input", "Browser storage is unavailable.");
  }
  return window.localStorage;
}

function queueId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `queue-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

function assertIso(value: string): string {
  if (!z.iso.datetime().safeParse(value).success) {
    throw new QueueStoreError(
      "invalid_input",
      "The queue clock returned an invalid timestamp.",
    );
  }
  return value;
}

function cloneItem(item: QueueItem): QueueItem {
  return { ...item };
}

function normalizePositions(items: readonly QueueItem[]): QueueItem[] {
  return [...items]
    .sort((left, right) => left.position - right.position)
    .map((item, position) => ({ ...item, position }));
}

export function createQueueStore(
  storage: StudyLoopStorage = defaultStorage(),
  clock: () => string = defaultClock,
): QueueStore {
  function read(): QueueEnvelope {
    const raw = storage.getItem(STUDY_QUEUE_STORAGE_KEY);
    if (raw === null) {
      return { schema_version: "study-queue.v1", items: [] };
    }

    try {
      const parsed = QueueEnvelopeSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        throw new Error("invalid envelope");
      }
      return parsed.data;
    } catch {
      throw new QueueStoreError(
        "invalid_storage",
        "Stored queue data is invalid and was left unchanged.",
      );
    }
  }

  function write(envelope: QueueEnvelope): void {
    const parsed = QueueEnvelopeSchema.safeParse(envelope);
    if (!parsed.success) {
      throw new QueueStoreError("invalid_input", "The queue update is invalid.");
    }

    try {
      storage.setItem(STUDY_QUEUE_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      throw new QueueStoreError(
        "write_failed",
        "The queue could not be saved on this device.",
      );
    }
  }

  return {
    list() {
      return normalizePositions(read().items).map(cloneItem);
    },

    enqueue(contentId) {
      const normalizedContentId = contentId.trim();
      if (normalizedContentId.length === 0 || normalizedContentId.length > 512) {
        throw new QueueStoreError(
          "invalid_input",
          "A valid content ID is required.",
        );
      }
      const envelope = read();
      const items = normalizePositions(envelope.items);
      const existing = items.find(
        (item) => item.contentId === normalizedContentId,
      );
      if (existing !== undefined) {
        return cloneItem(existing);
      }
      const next: QueueItem = {
        id: queueId(),
        contentId: normalizedContentId,
        enqueuedAt: assertIso(clock()),
        position: items.length,
      };
      write({ ...envelope, items: [...items, next] });
      return cloneItem(next);
    },

    remove(contentId) {
      const envelope = read();
      const items = normalizePositions(
        envelope.items.filter((item) => item.contentId !== contentId),
      );
      write({ ...envelope, items });
      return items.map(cloneItem);
    },

    dequeueFirst() {
      const envelope = read();
      const items = normalizePositions(envelope.items);
      const first = items[0];
      if (first === undefined) {
        return null;
      }
      write({ ...envelope, items: normalizePositions(items.slice(1)) });
      return cloneItem(first);
    },
  };
}
