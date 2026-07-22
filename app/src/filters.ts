import type { ExerciseSummary, FilterState } from "./types.js";

export const DEFAULT_FILTERS: FilterState = {
  examVariant: "academic",
  skill: "all",
  part: "",
  packId: "",
};

export function variantMatches(
  exerciseVariant: ExerciseSummary["exam_variant"],
  requestedVariant: FilterState["examVariant"],
): boolean {
  return exerciseVariant === "shared" || exerciseVariant === requestedVariant;
}

export function exerciseMatches(exercise: ExerciseSummary, filters: FilterState): boolean {
  if (!variantMatches(exercise.exam_variant, filters.examVariant)) {
    return false;
  }
  if (filters.skill !== "all" && exercise.skill !== filters.skill) {
    return false;
  }
  if (filters.part && exercise.part !== filters.part) {
    return false;
  }
  const packId = exercise.pack_id ?? exercise.source?.pack_id ?? "";
  return !filters.packId || packId === filters.packId;
}

export function filterExercises(
  exercises: readonly ExerciseSummary[],
  filters: FilterState,
): ExerciseSummary[] {
  return exercises.filter((exercise) => exerciseMatches(exercise, filters));
}

export function availableParts(exercises: readonly ExerciseSummary[], filters: FilterState): string[] {
  return [...new Set(
    exercises
      .filter((exercise) => variantMatches(exercise.exam_variant, filters.examVariant))
      .filter((exercise) => filters.skill === "all" || exercise.skill === filters.skill)
      .map((exercise) => exercise.part),
  )].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

export function availablePacks(exercises: readonly ExerciseSummary[]): Array<{ id: string; label: string }> {
  const packs = new Map<string, string>();
  for (const exercise of exercises) {
    const id = exercise.pack_id ?? exercise.source?.pack_id;
    if (!id) {
      continue;
    }
    packs.set(id, exercise.source?.title ?? id);
  }
  return [...packs.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((left, right) => left.label.localeCompare(right.label));
}
