import { z } from "zod";

import type {
  ContentRef,
  StudyAnswerValue,
  StudySession,
} from "./model";

export const STUDY_SESSION_STORAGE_KEY =
  "ielts-workbench.study-sessions.v1";

export interface StudyLoopStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StudySessionStoreErrorCode =
  | "invalid_storage"
  | "invalid_input"
  | "not_found"
  | "invalid_state"
  | "write_failed";

export class StudySessionStoreError extends Error {
  constructor(
    readonly code: StudySessionStoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StudySessionStoreError";
  }
}

export interface StudySessionStore {
  listActive(): StudySession[];
  getByContentId(contentId: string): StudySession | null;
  start(content: ContentRef): StudySession;
  saveProgress(
    sessionId: string,
    patch: Pick<StudySession, "answers" | "notes" | "position">,
  ): StudySession;
  complete(sessionId: string): StudySession;
  clearCompleted(): void;
}

const ContentRefSchema = z
  .object({
    contentId: z.string().trim().min(1).max(512),
    kind: z.enum(["exercise", "editorial", "external", "user-material"]),
    title: z.string().trim().min(1).max(500),
    href: z.string().trim().min(1).max(2048),
  })
  .strict();

const AnswerValueSchema = z.union([
  z.string().max(50_000),
  z.array(z.string().max(10_000)).max(128),
]);

const SessionPositionSchema = z
  .object({
    questionId: z.string().max(512).nullable(),
    elapsedSeconds: z.number().int().nonnegative().max(31_536_000),
    readingPercent: z.number().min(0).max(100).nullable(),
  })
  .strict();

const StudySessionSchema = z
  .object({
    id: z.string().min(1).max(128),
    content: ContentRefSchema,
    status: z.enum(["active", "completed"]),
    answers: z.record(z.string().max(512), AnswerValueSchema),
    notes: z.string().max(100_000),
    position: SessionPositionSchema,
    startedAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(),
  })
  .strict();

const StudySessionEnvelopeSchema = z
  .object({
    schema_version: z.literal("study-sessions.v1"),
    sessions: z.array(StudySessionSchema).max(2_000),
  })
  .strict();

type StudySessionEnvelope = z.infer<typeof StudySessionEnvelopeSchema>;

function defaultClock(): string {
  return new Date().toISOString();
}

function defaultStorage(): StudyLoopStorage {
  if (typeof window === "undefined") {
    throw new StudySessionStoreError(
      "invalid_input",
      "Browser storage is unavailable.",
    );
  }
  return window.localStorage;
}

function sessionId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

function cloneAnswer(value: StudyAnswerValue): StudyAnswerValue {
  return Array.isArray(value) ? [...value] : value;
}

function cloneSession(session: StudySession): StudySession {
  return {
    ...session,
    content: { ...session.content },
    answers: Object.fromEntries(
      Object.entries(session.answers).map(([key, value]) => [
        key,
        cloneAnswer(value),
      ]),
    ),
    position: { ...session.position },
  };
}

function assertIso(value: string): string {
  if (!z.iso.datetime().safeParse(value).success) {
    throw new StudySessionStoreError(
      "invalid_input",
      "The session clock returned an invalid timestamp.",
    );
  }
  return value;
}

export function createStudySessionStore(
  storage: StudyLoopStorage = defaultStorage(),
  clock: () => string = defaultClock,
): StudySessionStore {
  function read(): StudySessionEnvelope {
    const raw = storage.getItem(STUDY_SESSION_STORAGE_KEY);
    if (raw === null) {
      return { schema_version: "study-sessions.v1", sessions: [] };
    }

    try {
      const parsed = StudySessionEnvelopeSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        throw new Error("invalid envelope");
      }
      return parsed.data;
    } catch {
      throw new StudySessionStoreError(
        "invalid_storage",
        "Stored study sessions are invalid and were left unchanged.",
      );
    }
  }

  function write(envelope: StudySessionEnvelope): void {
    const parsed = StudySessionEnvelopeSchema.safeParse(envelope);
    if (!parsed.success) {
      throw new StudySessionStoreError(
        "invalid_input",
        "The study session update is invalid.",
      );
    }

    try {
      storage.setItem(STUDY_SESSION_STORAGE_KEY, JSON.stringify(parsed.data));
    } catch {
      throw new StudySessionStoreError(
        "write_failed",
        "The study session could not be saved on this device.",
      );
    }
  }

  function findSession(
    sessions: readonly StudySession[],
    id: string,
  ): number {
    const index = sessions.findIndex((session) => session.id === id);
    if (index < 0) {
      throw new StudySessionStoreError("not_found", "Study session not found.");
    }
    return index;
  }

  return {
    listActive() {
      return read()
        .sessions.filter((session) => session.status === "active")
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
        .map(cloneSession);
    },

    getByContentId(contentId) {
      return (
        read()
          .sessions.filter(
            (session) =>
              session.status === "active" &&
              session.content.contentId === contentId,
          )
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
          .map(cloneSession)[0] ?? null
      );
    },

    start(content) {
      const envelope = read();
      const existing = envelope.sessions.find(
        (session) =>
          session.status === "active" &&
          session.content.contentId === content.contentId,
      );
      if (existing !== undefined) {
        return cloneSession(existing);
      }

      const parsedContent = ContentRefSchema.safeParse(content);
      if (!parsedContent.success) {
        throw new StudySessionStoreError(
          "invalid_input",
          "The study content reference is invalid.",
        );
      }
      const now = assertIso(clock());
      const next: StudySession = {
        id: sessionId(),
        content: parsedContent.data,
        status: "active",
        answers: {},
        notes: "",
        position: {
          questionId: null,
          elapsedSeconds: 0,
          readingPercent: null,
        },
        startedAt: now,
        updatedAt: now,
        completedAt: null,
      };
      write({ ...envelope, sessions: [...envelope.sessions, next] });
      return cloneSession(next);
    },

    saveProgress(id, patch) {
      const envelope = read();
      const index = findSession(envelope.sessions, id);
      const current = envelope.sessions[index];
      if (current.status !== "active") {
        throw new StudySessionStoreError(
          "invalid_state",
          "Completed study sessions cannot be edited.",
        );
      }
      const updated: StudySession = {
        ...current,
        answers: Object.fromEntries(
          Object.entries(patch.answers).map(([key, value]) => [
            key,
            cloneAnswer(value),
          ]),
        ),
        notes: patch.notes,
        position: { ...patch.position },
        updatedAt: assertIso(clock()),
      };
      const sessions = [...envelope.sessions];
      sessions[index] = updated;
      write({ ...envelope, sessions });
      return cloneSession(updated);
    },

    complete(id) {
      const envelope = read();
      const index = findSession(envelope.sessions, id);
      const current = envelope.sessions[index];
      if (current.status === "completed") {
        return cloneSession(current);
      }
      const now = assertIso(clock());
      const completed: StudySession = {
        ...current,
        status: "completed",
        updatedAt: now,
        completedAt: now,
      };
      const sessions = [...envelope.sessions];
      sessions[index] = completed;
      write({ ...envelope, sessions });
      return cloneSession(completed);
    },

    clearCompleted() {
      const envelope = read();
      write({
        ...envelope,
        sessions: envelope.sessions.filter(
          (session) => session.status !== "completed",
        ),
      });
    },
  };
}
