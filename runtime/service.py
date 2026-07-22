"""HTTP-independent application service with public-data redaction."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any
from urllib.parse import quote

from .attempts import AppendResult, AttemptStore, attempt_record_to_dict
from .banks import BankRepository, ExerciseFilters
from .errors import ValidationError
from .marking import score_attempt
from .models import Exercise, MediaRef, ResponseField
from .reports import build_progress, progress_to_dict
from .resources import ResolvedResource, resolve_exercise_resource
from .settings import WorkspacePaths
from .validation import SKILLS, parse_attempt_submission

_PRIVATE_KEYS = frozenset(
    {
        "accepted",
        "answer",
        "answer_key",
        "exact_key",
        "filesystem_path",
        "landing_url",
        "path",
        "provenance_url",
        "relative_path",
        "source_url",
        "terms_url",
        "url",
    }
)


def _public_content(value: object) -> object:
    if isinstance(value, Mapping):
        return {
            str(key): _public_content(item)
            for key, item in value.items()
            if str(key).casefold() not in _PRIVATE_KEYS
            and not str(key).casefold().endswith("_url")
            and not str(key).casefold().endswith("_path")
        }
    if isinstance(value, Sequence) and not isinstance(value, (str, bytes, bytearray)):
        return [_public_content(item) for item in value]
    return value


def _field_to_dict(field: ResponseField) -> dict[str, object]:
    return {
        "field_id": field.field_id,
        "label": field.label,
        "kind": field.kind,
        "required": field.required,
        "options": list(field.options),
    }


def _resource_to_dict(exercise: Exercise, reference: MediaRef) -> dict[str, object]:
    result: dict[str, object] = {
        "asset_id": reference.asset_id,
        "media_type": reference.media_type,
        "role": reference.role,
        "url": (
            f"/api/v1/exercises/{quote(exercise.exercise_id, safe='')}"
            f"/resources/{quote(reference.asset_id, safe='')}"
        ),
    }
    if reference.page_start is not None:
        result["page_start"] = reference.page_start
    if reference.page_end is not None:
        result["page_end"] = reference.page_end
    return result


def exercise_summary_to_dict(exercise: Exercise, *, available: bool = True) -> dict[str, object]:
    return {
        "exercise_id": exercise.exercise_id,
        "pack_id": exercise.pack_id,
        "title": exercise.title,
        "exam_variant": exercise.exam_variant,
        "skill": exercise.skill,
        "part": exercise.part,
        "task_type": exercise.task_type,
        "difficulty": exercise.difficulty,
        "duration_seconds": exercise.duration_seconds,
        "question_count": exercise.question_count,
        "copyright_status": exercise.copyright_status,
        "private_only": exercise.private_only,
        "available": available,
    }


def exercise_public_to_dict(exercise: Exercise) -> dict[str, object]:
    """Serialize an exercise without keys, answer refs, paths, or provenance URLs."""

    result = exercise_summary_to_dict(exercise)
    result.update(
        {
            "content_blocks": _public_content(exercise.content_blocks),
            "resources": [
                _resource_to_dict(exercise, reference)
                for reference in exercise.public_resource_refs
            ],
            "response_schema": {
                "fields": [_field_to_dict(field) for field in exercise.response_fields]
            },
            "marking": {"mode": exercise.marking_mode},
        }
    )
    return result


class WorkbenchService:
    def __init__(
        self,
        paths: WorkspacePaths,
        repository: BankRepository | None = None,
        store: AttemptStore | None = None,
    ) -> None:
        self.paths = paths
        self.repository = repository or BankRepository.load(paths)
        self.store = store or AttemptStore(paths.history_file)

    @classmethod
    def from_paths(cls, paths: WorkspacePaths | None = None) -> "WorkbenchService":
        return cls(paths or WorkspacePaths.default())

    def health(self) -> dict[str, object]:
        return {
            "status": "ok",
            "runtime_version": "0.1.0",
            "bank_schema": "bank.v1",
            "attempt_schema": "attempt.v1",
            "pack_count": len(self.repository.packs),
            "exercise_count": len(self.repository.list(ExerciseFilters(available_only=False))),
        }

    def list_exercises(self, filters: ExerciseFilters | None = None) -> list[dict[str, object]]:
        return [
            exercise_summary_to_dict(exercise)
            for exercise in self.repository.list(filters)
        ]

    def get_exercise(self, exercise_id: str) -> dict[str, object]:
        return exercise_public_to_dict(self.repository.get(exercise_id))

    def resolve_resource(self, exercise_id: str, asset_id: str) -> ResolvedResource:
        exercise = self.repository.get(exercise_id)
        pack = self.repository.pack_for(exercise_id)
        return resolve_exercise_resource(self.paths, pack, exercise, asset_id)

    def submit_attempt(self, raw: object) -> AppendResult:
        submission = parse_attempt_submission(raw)
        exercise = self.repository.get(submission.exercise_id)
        fields = {field.field_id: field for field in exercise.response_fields}
        unknown = sorted(set(submission.answers).difference(fields))
        if unknown:
            raise ValidationError(
                "answers contain unknown fields",
                fields={field_id: "unknown response field" for field_id in unknown},
            )
        for field_id, answer in submission.answers.items():
            field = fields[field_id]
            if field.kind == "multi_choice":
                if not isinstance(answer, tuple):
                    raise ValidationError(
                        f"answer {field_id} must be an array",
                        fields={field_id: "expected an array"},
                    )
                invalid = [item for item in answer if item not in field.options]
                if invalid:
                    raise ValidationError(
                        f"answer {field_id} contains an invalid option",
                        fields={field_id: "invalid option"},
                    )
            else:
                if not isinstance(answer, str):
                    raise ValidationError(
                        f"answer {field_id} must be a string",
                        fields={field_id: "expected a string"},
                    )
                if field.kind == "single_choice" and answer and answer not in field.options:
                    raise ValidationError(
                        f"answer {field_id} contains an invalid option",
                        fields={field_id: "invalid option"},
                    )
        objective_score = score_attempt(exercise, submission.answers)
        return self.store.append(submission, exercise, objective_score)

    def get_attempt(self, attempt_id: str) -> dict[str, object]:
        return attempt_record_to_dict(self.store.get(attempt_id))

    def list_attempts(
        self,
        *,
        limit: int = 50,
        skill: str | None = None,
        exercise_id: str | None = None,
    ) -> list[dict[str, object]]:
        if skill is not None and skill not in SKILLS:
            raise ValidationError("skill is invalid", fields={"skill": "unsupported value"})
        return [
            attempt_record_to_dict(record)
            for record in self.store.list(limit=limit, skill=skill, exercise_id=exercise_id)
        ]

    def progress(self) -> dict[str, object]:
        return progress_to_dict(build_progress(self.store.iter_valid()))
