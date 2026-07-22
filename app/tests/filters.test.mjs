import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_FILTERS, filterExercises } from "../dist/filters.js";

const base = {
  title: "Fixture",
  skill: "listening",
  part: "1",
  task_type: "form_completion",
  duration_seconds: 300,
  question_count: 1,
};

test("Academic is the default exam variant", () => {
  assert.equal(DEFAULT_FILTERS.examVariant, "academic");
});

test("Academic filtering includes shared exercises but excludes General Training", () => {
  const exercises = [
    { ...base, exercise_id: "academic", exam_variant: "academic" },
    { ...base, exercise_id: "shared", exam_variant: "shared" },
    { ...base, exercise_id: "gt", exam_variant: "general_training" },
  ];

  assert.deepEqual(
    filterExercises(exercises, DEFAULT_FILTERS).map(({ exercise_id }) => exercise_id),
    ["academic", "shared"],
  );
});
