"""Append-only, idempotent local attempt history."""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from types import MappingProxyType
from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from .errors import NotFoundError, ValidationError
from .models import (
    AnswerValue,
    AttemptRecord,
    AttemptSubmission,
    Exercise,
    ObjectiveScore,
)


@dataclass(frozen=True)
class AppendResult:
    record: AttemptRecord
    replayed: bool


@dataclass(frozen=True)
class HistoryReadIssue:
    line_number: int
    message: str


_LOCKS_GUARD = threading.Lock()
_PATH_LOCKS: dict[Path, threading.RLock] = {}


def _lock_for(path: Path) -> threading.RLock:
    resolved = path.resolve()
    with _LOCKS_GUARD:
        lock = _PATH_LOCKS.get(resolved)
        if lock is None:
            lock = threading.RLock()
            _PATH_LOCKS[resolved] = lock
        return lock


def objective_score_to_dict(score: ObjectiveScore | None) -> dict[str, object] | None:
    if score is None:
        return None
    return {
        "answered_items": score.answered_items,
        "correct_items": score.correct_items,
        "accuracy": score.accuracy,
        "item_results": dict(score.item_results),
    }


def attempt_record_to_dict(record: AttemptRecord) -> dict[str, object]:
    return {
        "schema_version": record.schema_version,
        "attempt_id": record.attempt_id,
        "client_submission_id": record.client_submission_id,
        "exercise_id": record.exercise_id,
        "skill": record.skill,
        "task_type": record.task_type,
        "started_at": record.started_at,
        "submitted_at": record.submitted_at,
        "duration_seconds": record.duration_seconds,
        "answers": {
            key: list(value) if isinstance(value, tuple) else value
            for key, value in record.answers.items()
        },
        "learner_notes": record.learner_notes,
        "objective_score": objective_score_to_dict(record.objective_score),
        "ai_review_status": record.ai_review_status,
    }


def attempt_record_from_cloud(value: Mapping[str, Any]) -> AttemptRecord:
    """Map one validated compact cloud record to ``attempt-record.v1``.

    The cloud ledger intentionally does not contain learner answers,
    learner-authored notes, start time, or duration. Those fields therefore use
    neutral values; ``learner_notes`` carries only the original cloud ID for
    traceability. Only Worker-marked records become objective evidence; legacy
    and self-marked imports remain visible without becoming trusted scores.
    """

    cloud_attempt_id = str(value["attempt_id"])
    attempt_id = str(
        uuid5(NAMESPACE_URL, f"ielts-cloud-attempt:{cloud_attempt_id}")
    )
    submitted_at = str(value["submitted_at"])
    marking_mode = str(value["marking_mode"])
    skill_value = value.get("skill")
    skill = skill_value if isinstance(skill_value, str) else "unknown"
    question_results = value["question_results"]
    if not isinstance(question_results, list):
        raise ValueError("question_results must be a list")

    task_types = {
        result.get("task_type")
        for result in question_results
        if isinstance(result, Mapping)
        and isinstance(result.get("task_type"), str)
        and result.get("task_type")
    }
    if len(task_types) == 1:
        task_type = next(iter(task_types))
    elif task_types:
        task_type = "mixed"
    else:
        task_type = "unclassified"

    objective_score: ObjectiveScore | None = None
    total = value["total"]
    correct = value["correct"]
    if marking_mode == "server_marked" and isinstance(total, int) and total > 0:
        answered_results = [
            result
            for result in question_results
            if isinstance(result, Mapping)
            and isinstance(result.get("task_type"), str)
        ]
        item_results = {
            str(result["question_id"]): bool(result["correct"])
            for result in answered_results
        }
        item_task_types = {
            str(result["question_id"]): str(result["task_type"])
            for result in answered_results
        }
        answered_items = len(answered_results)
        objective_score = ObjectiveScore(
            answered_items=answered_items,
            correct_items=int(correct),
            accuracy=(int(correct) / answered_items if answered_items else 0.0),
            item_results=MappingProxyType(item_results),
            item_task_types=MappingProxyType(item_task_types),
        )

    return AttemptRecord(
        schema_version="attempt-record.v1",
        attempt_id=attempt_id,
        client_submission_id=attempt_id,
        exercise_id=str(value["practice_id"]),
        skill=skill,
        task_type=task_type,
        started_at=submitted_at,
        submitted_at=submitted_at,
        duration_seconds=0,
        answers=MappingProxyType({}),
        learner_notes=f"cloud_attempt_id={cloud_attempt_id}",
        objective_score=objective_score,
        ai_review_status=(
            "not_required" if marking_mode == "server_marked" else "self_review_required"
        ),
    )


def _required_string(raw: Mapping[str, Any], key: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not value:
        raise ValueError(f"{key} must be a non-empty string")
    return value


def _parse_timestamp(value: str, key: str) -> str:
    normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        raise ValueError(f"{key} must include a timezone")
    return value


def _record_from_dict(value: object) -> AttemptRecord:
    if not isinstance(value, Mapping):
        raise ValueError("record must be an object")
    if value.get("schema_version") != "attempt-record.v1":
        raise ValueError("unsupported attempt record schema")
    attempt_id = _required_string(value, "attempt_id")
    client_id = _required_string(value, "client_submission_id")
    UUID(attempt_id)
    UUID(client_id)
    answers_raw = value.get("answers")
    if not isinstance(answers_raw, Mapping):
        raise ValueError("answers must be an object")
    answers: dict[str, AnswerValue] = {}
    for key, answer in answers_raw.items():
        if not isinstance(key, str) or not key:
            raise ValueError("answer field IDs must be non-empty strings")
        if isinstance(answer, str):
            answers[key] = answer
        elif isinstance(answer, list) and all(isinstance(item, str) for item in answer):
            answers[key] = tuple(answer)
        else:
            raise ValueError(f"invalid answer value for {key}")
    score_raw = value.get("objective_score")
    score: ObjectiveScore | None = None
    if score_raw is not None:
        if not isinstance(score_raw, Mapping):
            raise ValueError("objective_score must be an object or null")
        answered = score_raw.get("answered_items")
        correct = score_raw.get("correct_items")
        accuracy = score_raw.get("accuracy")
        item_results = score_raw.get("item_results")
        if type(answered) is not int or answered < 1:
            raise ValueError("objective_score.answered_items is invalid")
        if type(correct) is not int or not 0 <= correct <= answered:
            raise ValueError("objective_score.correct_items is invalid")
        if not isinstance(accuracy, (int, float)) or not 0 <= float(accuracy) <= 1:
            raise ValueError("objective_score.accuracy is invalid")
        if not isinstance(item_results, Mapping) or not all(
            isinstance(key, str) and type(result) is bool for key, result in item_results.items()
        ):
            raise ValueError("objective_score.item_results is invalid")
        score = ObjectiveScore(answered, correct, float(accuracy), MappingProxyType(dict(item_results)))
    duration = value.get("duration_seconds")
    if type(duration) is not int or duration < 0:
        raise ValueError("duration_seconds must be a non-negative integer")
    learner_notes = value.get("learner_notes")
    if not isinstance(learner_notes, str):
        raise ValueError("learner_notes must be a string")
    return AttemptRecord(
        schema_version="attempt-record.v1",
        attempt_id=attempt_id,
        client_submission_id=client_id,
        exercise_id=_required_string(value, "exercise_id"),
        skill=_required_string(value, "skill"),
        task_type=_required_string(value, "task_type"),
        started_at=_parse_timestamp(_required_string(value, "started_at"), "started_at"),
        submitted_at=_parse_timestamp(_required_string(value, "submitted_at"), "submitted_at"),
        duration_seconds=duration,
        answers=MappingProxyType(answers),
        learner_notes=learner_notes,
        objective_score=score,
        ai_review_status=_required_string(value, "ai_review_status"),
    )


class AttemptStore:
    """One append-only JSONL file with process-local path locking."""

    def __init__(self, path: Path | str) -> None:
        self.path = Path(path).resolve()
        self._lock = _lock_for(self.path)
        self._last_read_issues: tuple[HistoryReadIssue, ...] = ()

    @property
    def last_read_issues(self) -> tuple[HistoryReadIssue, ...]:
        return self._last_read_issues

    def _read_locked(self) -> tuple[AttemptRecord, ...]:
        if not self.path.exists():
            self._last_read_issues = ()
            return ()
        records: list[AttemptRecord] = []
        issues: list[HistoryReadIssue] = []
        try:
            lines = self.path.read_text(encoding="utf-8").splitlines()
        except (OSError, UnicodeError) as exc:
            raise ValidationError(f"cannot read attempt history: {exc}") from exc
        for line_number, line in enumerate(lines, start=1):
            if not line.strip():
                issues.append(HistoryReadIssue(line_number, "blank line"))
                continue
            try:
                records.append(_record_from_dict(json.loads(line)))
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                issues.append(HistoryReadIssue(line_number, str(exc)))
        self._last_read_issues = tuple(issues)
        return tuple(records)

    def append(
        self,
        submission: AttemptSubmission,
        exercise: Exercise,
        objective_score: ObjectiveScore | None,
    ) -> AppendResult:
        if submission.exercise_id != exercise.exercise_id:
            raise ValidationError("submission exercise_id does not match exercise")
        with self._lock:
            for record in self._read_locked():
                if record.client_submission_id == submission.client_submission_id:
                    return AppendResult(record=record, replayed=True)
            if exercise.marking_mode == "coach_review":
                review_status = "pending"
            elif exercise.marking_mode == "self_review":
                review_status = "self_review_required"
            else:
                review_status = "not_required"
            record = AttemptRecord(
                schema_version="attempt-record.v1",
                attempt_id=str(uuid4()),
                client_submission_id=submission.client_submission_id,
                exercise_id=submission.exercise_id,
                skill=exercise.skill,
                task_type=exercise.task_type,
                started_at=submission.started_at,
                submitted_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                duration_seconds=submission.duration_seconds,
                answers=MappingProxyType(dict(submission.answers)),
                learner_notes=submission.learner_notes,
                objective_score=objective_score,
                ai_review_status=review_status,
            )
            payload = json.dumps(
                attempt_record_to_dict(record),
                ensure_ascii=False,
                separators=(",", ":"),
            ).encode("utf-8") + b"\n"
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.open("ab") as output:
                output.write(payload)
                output.flush()
                os.fsync(output.fileno())
            return AppendResult(record=record, replayed=False)

    def get(self, attempt_id: str) -> AttemptRecord:
        with self._lock:
            for record in self._read_locked():
                if record.attempt_id == attempt_id:
                    return record
        raise NotFoundError(f"attempt not found: {attempt_id}")

    def list(
        self,
        *,
        limit: int = 50,
        skill: str | None = None,
        exercise_id: str | None = None,
    ) -> tuple[AttemptRecord, ...]:
        if type(limit) is not int or not 1 <= limit <= 1000:
            raise ValidationError("limit must be between 1 and 1000", fields={"limit": "out of range"})
        with self._lock:
            records = self._read_locked()
        filtered = [
            record
            for record in records
            if (skill is None or record.skill == skill)
            and (exercise_id is None or record.exercise_id == exercise_id)
        ]
        return tuple(reversed(filtered[-limit:]))

    def iter_valid(self) -> Iterator[AttemptRecord]:
        with self._lock:
            records = self._read_locked()
        return iter(records)
