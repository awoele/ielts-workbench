import type { AnswerValue, AttemptPayload, AttemptSession } from "./types.js";

export type UuidFactory = () => string;

export function createAttemptSession(
  exerciseId: string,
  startedAt: string,
  makeUuid: UuidFactory,
): AttemptSession {
  return {
    clientSubmissionId: makeUuid(),
    exerciseId,
    startedAt,
    answers: {},
    learnerNotes: "",
  };
}

export function updateAnswer(
  session: AttemptSession,
  fieldId: string,
  value: AnswerValue,
): AttemptSession {
  return {
    ...session,
    answers: { ...session.answers, [fieldId]: Array.isArray(value) ? [...value] : value },
  };
}

export function updateLearnerNotes(session: AttemptSession, learnerNotes: string): AttemptSession {
  return { ...session, learnerNotes };
}

export function buildAttemptPayload(
  session: AttemptSession,
  durationSeconds: number,
): AttemptPayload {
  return {
    schema_version: "attempt.v1",
    client_submission_id: session.clientSubmissionId,
    exercise_id: session.exerciseId,
    started_at: session.startedAt,
    duration_seconds: Math.max(0, Math.floor(durationSeconds)),
    answers: Object.fromEntries(
      Object.entries(session.answers).map(([fieldId, value]) => [
        fieldId,
        Array.isArray(value) ? [...value] : value,
      ]),
    ),
    learner_notes: session.learnerNotes,
  };
}
