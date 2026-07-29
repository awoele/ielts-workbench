from __future__ import annotations

import unittest
from dataclasses import replace
from types import MappingProxyType

from runtime.models import AttemptRecord, ObjectiveScore
from runtime.reports import build_progress, progress_to_dict


def record(
    *,
    attempt_id: str,
    skill: str,
    task_type: str,
    submitted_at: str,
    correct: int | None,
    total: int = 4,
    duration: int = 60,
) -> AttemptRecord:
    score = None
    if correct is not None:
        score = ObjectiveScore(
            total,
            correct,
            correct / total,
            MappingProxyType({f"q{index}": index <= correct for index in range(1, total + 1)}),
        )
    return AttemptRecord(
        schema_version="attempt-record.v1",
        attempt_id=attempt_id,
        client_submission_id=f"client-{attempt_id}",
        exercise_id=f"exercise-{attempt_id}",
        skill=skill,
        task_type=task_type,
        started_at="2026-07-22T00:00:00Z",
        submitted_at=submitted_at,
        duration_seconds=duration,
        answers=MappingProxyType({}),
        learner_notes="",
        objective_score=score,
        ai_review_status="not_required" if score else "pending",
    )


class ProgressReportTests(unittest.TestCase):
    def test_empty_report_always_has_four_skill_rows(self) -> None:
        report = progress_to_dict(build_progress([]))
        self.assertEqual("progress.v1", report["schema_version"])
        self.assertEqual(0, report["attempt_count"])
        self.assertIsNone(report["last_attempt_at"])
        self.assertIsNone(report["weakest"])
        self.assertEqual(
            ["listening", "reading", "writing", "speaking"],
            [row["skill"] for row in report["by_skill"]],
        )

    def test_weakest_uses_only_deterministic_objective_evidence(self) -> None:
        records = [
            record(attempt_id="1", skill="listening", task_type="form", submitted_at="2026-07-22T01:00:00Z", correct=3),
            record(attempt_id="2", skill="reading", task_type="matching", submitted_at="2026-07-22T02:00:00Z", correct=1),
            record(attempt_id="3", skill="writing", task_type="task2", submitted_at="2026-07-22T03:00:00Z", correct=None),
            record(attempt_id="4", skill="speaking", task_type="long_turn", submitted_at="2026-07-22T04:00:00Z", correct=None),
        ]
        report = progress_to_dict(build_progress(records))
        self.assertEqual(4, report["attempt_count"])
        self.assertEqual(
            {"skill": "reading", "task_type": "matching", "accuracy": 0.25, "evidence_items": 4},
            report["weakest"],
        )
        writing = next(row for row in report["by_skill"] if row["skill"] == "writing")
        self.assertIsNone(writing["objective_accuracy"])
        self.assertNotIn("band", str(report).casefold())

    def test_skill_totals_and_latest_timestamp_are_aggregated(self) -> None:
        records = [
            record(attempt_id="1", skill="reading", task_type="short", submitted_at="2026-07-22T01:00:00Z", correct=2, duration=50),
            record(attempt_id="2", skill="reading", task_type="short", submitted_at="2026-07-22T03:00:00Z", correct=4, duration=70),
        ]
        report = progress_to_dict(build_progress(records))
        reading = next(row for row in report["by_skill"] if row["skill"] == "reading")
        self.assertEqual(2, reading["attempt_count"])
        self.assertEqual((8, 6, 0.75, 120), (reading["answered_items"], reading["correct_items"], reading["objective_accuracy"], reading["total_duration_seconds"]))
        self.assertEqual("2026-07-22T03:00:00Z", report["last_attempt_at"])

    def test_mixed_attempt_evidence_is_aggregated_by_question_task_type(self) -> None:
        mixed = record(
            attempt_id="mixed",
            skill="reading",
            task_type="mixed",
            submitted_at="2026-07-22T03:00:00Z",
            correct=2,
        )
        mixed = replace(
            mixed,
            objective_score=ObjectiveScore(
                answered_items=4,
                correct_items=2,
                accuracy=0.5,
                item_results=MappingProxyType(
                    {"q1": True, "q2": True, "q3": False, "q4": False}
                ),
                item_task_types=MappingProxyType(
                    {
                        "q1": "true_false_not_given",
                        "q2": "true_false_not_given",
                        "q3": "multiple_choice",
                        "q4": "multiple_choice",
                    }
                ),
            ),
        )

        weakest = progress_to_dict(build_progress([mixed]))["weakest"]
        self.assertEqual(
            {
                "skill": "reading",
                "task_type": "multiple_choice",
                "accuracy": 0.0,
                "evidence_items": 2,
            },
            weakest,
        )


if __name__ == "__main__":
    unittest.main()
