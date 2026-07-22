"""Regenerate progress summaries from immutable attempt evidence."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from .models import AttemptRecord, ProgressSummary, SkillProgress, WeakestEvidence

SKILL_ORDER = ("listening", "reading", "writing", "speaking")


@dataclass
class _Bucket:
    attempt_count: int = 0
    answered_items: int = 0
    correct_items: int = 0
    total_duration_seconds: int = 0
    last_attempt_at: str | None = None


def build_progress(records: Iterable[AttemptRecord]) -> ProgressSummary:
    materialized = tuple(records)
    skill_buckets = {skill: _Bucket() for skill in SKILL_ORDER}
    evidence: dict[tuple[str, str], list[int]] = {}
    for record in materialized:
        if record.skill not in skill_buckets:
            continue
        bucket = skill_buckets[record.skill]
        bucket.attempt_count += 1
        bucket.total_duration_seconds += record.duration_seconds
        if bucket.last_attempt_at is None or record.submitted_at > bucket.last_attempt_at:
            bucket.last_attempt_at = record.submitted_at
        if record.objective_score is not None:
            score = record.objective_score
            bucket.answered_items += score.answered_items
            bucket.correct_items += score.correct_items
            totals = evidence.setdefault((record.skill, record.task_type), [0, 0])
            totals[0] += score.correct_items
            totals[1] += score.answered_items

    by_skill = tuple(
        SkillProgress(
            skill=skill,
            attempt_count=bucket.attempt_count,
            answered_items=bucket.answered_items,
            correct_items=bucket.correct_items,
            objective_accuracy=(
                bucket.correct_items / bucket.answered_items
                if bucket.answered_items
                else None
            ),
            total_duration_seconds=bucket.total_duration_seconds,
            last_attempt_at=bucket.last_attempt_at,
        )
        for skill, bucket in skill_buckets.items()
    )

    weakest: WeakestEvidence | None = None
    if evidence:
        skill_index = {skill: index for index, skill in enumerate(SKILL_ORDER)}
        (skill, task_type), (correct, total) = min(
            evidence.items(),
            key=lambda item: (
                item[1][0] / item[1][1],
                -item[1][1],
                skill_index[item[0][0]],
                item[0][1],
            ),
        )
        weakest = WeakestEvidence(skill, task_type, correct / total, total)

    last_attempt_at = max(
        (record.submitted_at for record in materialized),
        default=None,
    )
    return ProgressSummary(
        schema_version="progress.v1",
        attempt_count=len(materialized),
        last_attempt_at=last_attempt_at,
        weakest=weakest,
        by_skill=by_skill,
    )


def progress_to_dict(summary: ProgressSummary) -> dict[str, object]:
    return {
        "schema_version": summary.schema_version,
        "attempt_count": summary.attempt_count,
        "last_attempt_at": summary.last_attempt_at,
        "weakest": (
            None
            if summary.weakest is None
            else {
                "skill": summary.weakest.skill,
                "task_type": summary.weakest.task_type,
                "accuracy": summary.weakest.accuracy,
                "evidence_items": summary.weakest.evidence_items,
            }
        ),
        "by_skill": [
            {
                "skill": row.skill,
                "attempt_count": row.attempt_count,
                "answered_items": row.answered_items,
                "correct_items": row.correct_items,
                "objective_accuracy": row.objective_accuracy,
                "total_duration_seconds": row.total_duration_seconds,
                "last_attempt_at": row.last_attempt_at,
            }
            for row in summary.by_skill
        ],
    }
