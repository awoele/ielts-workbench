import test from "node:test";
import assert from "node:assert/strict";

import { createTimer, formatClock, readTimer, startTimer, tickTimer } from "../dist/timer.js";

test("timer is deterministic and expires without submitting anything", () => {
  const idle = createTimer(3);
  const running = startTimer(idle, 1_000);
  const snapshot = readTimer(running, 5_500);
  const expired = tickTimer(running, 5_500);

  assert.deepEqual(snapshot, { phase: "expired", remainingSeconds: 0, elapsedSeconds: 4 });
  assert.equal(expired.phase, "expired");
  assert.equal("submit" in expired, false);
});

test("clock formatting covers minute and hour sessions", () => {
  assert.equal(formatClock(65), "01:05");
  assert.equal(formatClock(3_661), "01:01:01");
});
