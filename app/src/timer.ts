export type TimerPhase = "idle" | "running" | "expired";

export interface TimerState {
  durationSeconds: number;
  startedAtMs: number | null;
  phase: TimerPhase;
}

export interface TimerSnapshot {
  phase: TimerPhase;
  remainingSeconds: number;
  elapsedSeconds: number;
}

export function createTimer(durationSeconds: number): TimerState {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("durationSeconds must be a positive number");
  }
  return {
    durationSeconds: Math.floor(durationSeconds),
    startedAtMs: null,
    phase: "idle",
  };
}

export function startTimer(state: TimerState, nowMs: number): TimerState {
  if (state.startedAtMs !== null) {
    return state;
  }
  return { ...state, startedAtMs: nowMs, phase: "running" };
}

export function readTimer(state: TimerState, nowMs: number): TimerSnapshot {
  const elapsedSeconds = state.startedAtMs === null
    ? 0
    : Math.max(0, Math.floor((nowMs - state.startedAtMs) / 1_000));
  const remainingSeconds = Math.max(0, state.durationSeconds - elapsedSeconds);
  const phase: TimerPhase = state.startedAtMs === null
    ? "idle"
    : remainingSeconds === 0
      ? "expired"
      : "running";
  return { phase, remainingSeconds, elapsedSeconds };
}

export function tickTimer(state: TimerState, nowMs: number): TimerState {
  const snapshot = readTimer(state, nowMs);
  return snapshot.phase === state.phase ? state : { ...state, phase: snapshot.phase };
}

export function formatClock(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3_600);
  const minutes = Math.floor((safeSeconds % 3_600) / 60);
  const seconds = safeSeconds % 60;
  const pair = (value: number): string => value.toString().padStart(2, "0");
  return hours > 0
    ? `${pair(hours)}:${pair(minutes)}:${pair(seconds)}`
    : `${pair(minutes)}:${pair(seconds)}`;
}
