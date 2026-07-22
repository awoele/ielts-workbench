import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAttemptPayload,
  createAttemptSession,
  updateAnswer,
  updateLearnerNotes,
} from "../dist/attempt.js";

test("attempt payload preserves long text, multi-choice, and one retry UUID", () => {
  let session = createAttemptSession(
    "synthetic.academic.writing.task2.v1",
    "2026-07-22T09:00:00.000Z",
    () => "59f9c911-4162-4d96-b9df-d194003791a7",
  );
  session = updateAnswer(session, "essay", "A long response\nwith a second paragraph.");
  session = updateAnswer(session, "choices", ["A", "C"]);
  session = updateLearnerNotes(session, "复盘时检查论证。");

  const first = buildAttemptPayload(session, 1_245.9);
  const retry = buildAttemptPayload(session, 1_248.2);

  assert.equal(first.client_submission_id, retry.client_submission_id);
  assert.equal(first.answers.essay, "A long response\nwith a second paragraph.");
  assert.deepEqual(first.answers.choices, ["A", "C"]);
  assert.equal(first.duration_seconds, 1_245);
  assert.equal(first.learner_notes, "复盘时检查论证。");
});
