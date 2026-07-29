"""Immutable domain models for versioned banks, attempts, and progress."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Any, Mapping

AnswerValue = str | tuple[str, ...]


def immutable_mapping(values: Mapping[str, Any] | None = None) -> Mapping[str, Any]:
    """Return a shallow immutable mapping suitable for frozen dataclasses."""

    return MappingProxyType(dict(values or {}))


@dataclass(frozen=True)
class ResponseField:
    field_id: str
    label: str
    kind: str
    required: bool
    options: tuple[str, ...] = ()


@dataclass(frozen=True)
class MediaRef:
    asset_id: str
    relative_path: str
    media_type: str
    role: str | None = None
    page_start: int | None = None
    page_end: int | None = None


@dataclass(frozen=True)
class AnswerRef:
    asset_id: str
    relative_path: str
    media_type: str
    role: str | None = None


@dataclass(frozen=True)
class ExactAnswer:
    accepted: tuple[str, ...]
    case_sensitive: bool = False


@dataclass(frozen=True)
class Exercise:
    pack_id: str
    exercise_id: str
    title: str
    exam_variant: str
    skill: str
    part: str
    task_type: str
    difficulty: str
    duration_seconds: int
    question_count: int
    import_version: str
    copyright_status: str
    content_blocks: tuple[Mapping[str, Any], ...]
    source_refs: tuple[MediaRef, ...]
    media: tuple[MediaRef, ...]
    response_fields: tuple[ResponseField, ...]
    marking_mode: str
    exact_key: Mapping[str, ExactAnswer]
    answer_refs: tuple[AnswerRef, ...]
    private_only: bool

    @property
    def response_field_ids(self) -> tuple[str, ...]:
        return tuple(field.field_id for field in self.response_fields)

    @property
    def public_resource_refs(self) -> tuple[MediaRef, ...]:
        return self.source_refs + self.media


@dataclass(frozen=True)
class BankDocument:
    schema_version: str
    pack_id: str
    generated_at: str
    parser: Mapping[str, Any]
    private_only: bool
    provenance: Mapping[str, Any]
    exercises: tuple[Exercise, ...]


@dataclass(frozen=True)
class LoadedPack:
    document: BankDocument
    bank_path: Path
    pack_root: Path
    resource_root: Path
    manifest_path: Path | None
    manifest: Mapping[str, Any]
    generated: bool

    @property
    def pack_id(self) -> str:
        return self.document.pack_id

    @property
    def exercises(self) -> tuple[Exercise, ...]:
        return self.document.exercises


@dataclass(frozen=True)
class AttemptSubmission:
    schema_version: str
    client_submission_id: str
    exercise_id: str
    started_at: str
    duration_seconds: int
    answers: Mapping[str, AnswerValue]
    learner_notes: str


@dataclass(frozen=True)
class ObjectiveScore:
    answered_items: int
    correct_items: int
    accuracy: float
    item_results: Mapping[str, bool]
    # Cloud attempts may contain several IELTS task types in one exercise.
    # This stays runtime-only so the stable attempt-record.v1 JSON contract is
    # unchanged for existing local history files.
    item_task_types: Mapping[str, str] = field(
        default_factory=lambda: MappingProxyType({})
    )


@dataclass(frozen=True)
class AttemptRecord:
    schema_version: str
    attempt_id: str
    client_submission_id: str
    exercise_id: str
    skill: str
    task_type: str
    started_at: str
    submitted_at: str
    duration_seconds: int
    answers: Mapping[str, AnswerValue]
    learner_notes: str
    objective_score: ObjectiveScore | None
    ai_review_status: str


@dataclass(frozen=True)
class SkillProgress:
    skill: str
    attempt_count: int
    answered_items: int
    correct_items: int
    objective_accuracy: float | None
    total_duration_seconds: int
    last_attempt_at: str | None


@dataclass(frozen=True)
class WeakestEvidence:
    skill: str
    task_type: str
    accuracy: float
    evidence_items: int


@dataclass(frozen=True)
class ProgressSummary:
    schema_version: str
    attempt_count: int
    last_attempt_at: str | None
    weakest: WeakestEvidence | None
    by_skill: tuple[SkillProgress, ...]
