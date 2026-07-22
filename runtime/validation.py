"""Strict standard-library parsers for public JSON contracts."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from datetime import datetime
from pathlib import Path, PurePosixPath
from types import MappingProxyType
from typing import Any
from urllib.parse import unquote, urlsplit
from uuid import UUID

from .errors import ValidationError
from .models import (
    AnswerRef,
    AttemptSubmission,
    BankDocument,
    ExactAnswer,
    Exercise,
    MediaRef,
    ResponseField,
)

EXAM_VARIANTS = frozenset({"academic", "general_training", "shared"})
SKILLS = frozenset({"listening", "reading", "writing", "speaking"})
FIELD_KINDS = frozenset({"short_text", "long_text", "single_choice", "multi_choice"})
MARKING_MODES = frozenset({"objective", "self_review", "coach_review"})
DIFFICULTIES = frozenset({"introductory", "exam_standard", "challenging", "unspecified"})


def _fail(path: str, message: str) -> None:
    raise ValidationError(f"{path}: {message}", fields={path: message})


def _mapping(value: object, path: str) -> Mapping[str, Any]:
    if not isinstance(value, Mapping):
        _fail(path, "must be an object")
    return value


def _sequence(value: object, path: str) -> Sequence[Any]:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes, bytearray)):
        _fail(path, "must be an array")
    return value


def _string(value: object, path: str, *, allow_empty: bool = False) -> str:
    if not isinstance(value, str) or (not allow_empty and not value.strip()):
        _fail(path, "must be a non-empty string" if not allow_empty else "must be a string")
    return value


def _boolean(value: object, path: str) -> bool:
    if type(value) is not bool:
        _fail(path, "must be a boolean")
    return value


def _integer(value: object, path: str, *, minimum: int = 0) -> int:
    if type(value) is not int or value < minimum:
        _fail(path, f"must be an integer >= {minimum}")
    return value


def _enum(value: object, path: str, allowed: frozenset[str]) -> str:
    parsed = _string(value, path)
    if parsed not in allowed:
        _fail(path, f"must be one of: {', '.join(sorted(allowed))}")
    return parsed


def _timestamp(value: object, path: str) -> str:
    parsed = _string(value, path)
    normalized = parsed[:-1] + "+00:00" if parsed.endswith("Z") else parsed
    try:
        result = datetime.fromisoformat(normalized)
    except ValueError:
        _fail(path, "must be an ISO-8601 timestamp")
    if result.tzinfo is None:
        _fail(path, "must include a timezone")
    return parsed


def validate_posix_relative_path(value: object, path: str) -> str:
    """Reject absolute, encoded, Windows, URI, and traversal paths."""

    parsed = _string(value, path)
    if "\\" in parsed:
        _fail(path, "must use POSIX '/' separators")
    if unquote(parsed) != parsed:
        _fail(path, "percent-encoded paths are not allowed")
    split = urlsplit(parsed)
    if split.scheme or split.netloc or split.query or split.fragment:
        _fail(path, "must be a plain relative path")
    if parsed.startswith("/") or parsed.startswith("//") or re.match(r"^[A-Za-z]:", parsed):
        _fail(path, "absolute paths are not allowed")
    pure = PurePosixPath(parsed)
    if str(pure) != parsed or any(part in {"", ".", ".."} for part in pure.parts):
        _fail(path, "path must be normalized and cannot traverse")
    return parsed


def _immutable_json(value: object, path: str) -> object:
    if isinstance(value, Mapping):
        return MappingProxyType(
            {
                _string(key, f"{path}.<key>"): _immutable_json(item, f"{path}.{key}")
                for key, item in value.items()
            }
        )
    if isinstance(value, Sequence) and not isinstance(value, (str, bytes, bytearray)):
        return tuple(_immutable_json(item, f"{path}[]") for item in value)
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    _fail(path, "contains a non-JSON value")


def _parse_resource_ref(value: object, path: str) -> MediaRef:
    raw = _mapping(value, path)
    page_start = raw.get("page_start")
    page_end = raw.get("page_end")
    parsed_start = None if page_start is None else _integer(page_start, f"{path}.page_start", minimum=1)
    parsed_end = None if page_end is None else _integer(page_end, f"{path}.page_end", minimum=1)
    if parsed_start is not None and parsed_end is not None and parsed_end < parsed_start:
        _fail(path, "page_end cannot be before page_start")
    return MediaRef(
        asset_id=_string(raw.get("asset_id"), f"{path}.asset_id"),
        relative_path=validate_posix_relative_path(raw.get("relative_path"), f"{path}.relative_path"),
        media_type=_string(raw.get("media_type"), f"{path}.media_type"),
        role=None if raw.get("role") is None else _string(raw.get("role"), f"{path}.role"),
        page_start=parsed_start,
        page_end=parsed_end,
    )


def _parse_answer_ref(value: object, path: str) -> AnswerRef:
    ref = _parse_resource_ref(value, path)
    return AnswerRef(ref.asset_id, ref.relative_path, ref.media_type, ref.role)


def _parse_response_field(value: object, path: str) -> ResponseField:
    raw = _mapping(value, path)
    kind = _enum(raw.get("kind"), f"{path}.kind", FIELD_KINDS)
    options = tuple(
        _string(item, f"{path}.options[{index}]")
        for index, item in enumerate(_sequence(raw.get("options", []), f"{path}.options"))
    )
    if kind in {"single_choice", "multi_choice"} and len(options) < 2:
        _fail(f"{path}.options", "choice fields require at least two options")
    if kind not in {"single_choice", "multi_choice"} and options:
        _fail(f"{path}.options", "text fields cannot define options")
    if len(set(options)) != len(options):
        _fail(f"{path}.options", "options must be unique")
    return ResponseField(
        field_id=_string(raw.get("field_id"), f"{path}.field_id"),
        label=_string(raw.get("label"), f"{path}.label"),
        kind=kind,
        required=_boolean(raw.get("required"), f"{path}.required"),
        options=options,
    )


def _parse_exact_answer(value: object, path: str) -> ExactAnswer:
    raw = _mapping(value, path)
    accepted = tuple(
        _string(item, f"{path}.accepted[{index}]")
        for index, item in enumerate(_sequence(raw.get("accepted"), f"{path}.accepted"))
    )
    if not accepted:
        _fail(f"{path}.accepted", "must contain at least one accepted answer")
    return ExactAnswer(
        accepted=accepted,
        case_sensitive=_boolean(raw.get("case_sensitive", False), f"{path}.case_sensitive"),
    )


def _parse_exercise(value: object, path: str, pack_id: str) -> Exercise:
    raw = _mapping(value, path)
    response_raw = _mapping(raw.get("response_schema"), f"{path}.response_schema")
    fields = tuple(
        _parse_response_field(item, f"{path}.response_schema.fields[{index}]")
        for index, item in enumerate(
            _sequence(response_raw.get("fields"), f"{path}.response_schema.fields")
        )
    )
    if not fields:
        _fail(f"{path}.response_schema.fields", "must contain at least one field")
    field_ids = tuple(field.field_id for field in fields)
    if len(set(field_ids)) != len(field_ids):
        _fail(f"{path}.response_schema.fields", "field_id values must be unique")

    marking_raw = _mapping(raw.get("marking"), f"{path}.marking")
    marking_mode = _enum(marking_raw.get("mode"), f"{path}.marking.mode", MARKING_MODES)
    exact_raw = marking_raw.get("exact_key")
    if exact_raw is None:
        exact_key: Mapping[str, ExactAnswer] = MappingProxyType({})
    else:
        key_object = _mapping(exact_raw, f"{path}.marking.exact_key")
        exact_key = MappingProxyType(
            {
                _string(key, f"{path}.marking.exact_key.<key>"): _parse_exact_answer(
                    answer, f"{path}.marking.exact_key.{key}"
                )
                for key, answer in key_object.items()
            }
        )
        if set(exact_key) != set(field_ids):
            _fail(
                f"{path}.marking.exact_key",
                "keys must exactly match response field_id values",
            )
    if exact_key and marking_mode != "objective":
        _fail(f"{path}.marking.exact_key", "is allowed only for objective marking")

    source_refs = tuple(
        _parse_resource_ref(item, f"{path}.source_refs[{index}]")
        for index, item in enumerate(_sequence(raw.get("source_refs", []), f"{path}.source_refs"))
    )
    media = tuple(
        _parse_resource_ref(item, f"{path}.media[{index}]")
        for index, item in enumerate(_sequence(raw.get("media", []), f"{path}.media"))
    )
    answer_refs = tuple(
        _parse_answer_ref(item, f"{path}.marking.answer_refs[{index}]")
        for index, item in enumerate(
            _sequence(marking_raw.get("answer_refs", []), f"{path}.marking.answer_refs")
        )
    )
    resource_ids = [ref.asset_id for ref in source_refs + media]
    if len(resource_ids) != len(set(resource_ids)):
        _fail(path, "public resource asset_id values must be unique per exercise")
    if set(resource_ids).intersection(ref.asset_id for ref in answer_refs):
        _fail(path, "answer assets cannot also be public resources")

    content = tuple(
        _immutable_json(item, f"{path}.content_blocks[{index}]")
        for index, item in enumerate(
            _sequence(raw.get("content_blocks", []), f"{path}.content_blocks")
        )
    )
    for index, block in enumerate(content):
        if not isinstance(block, Mapping):
            _fail(f"{path}.content_blocks[{index}]", "must be an object")
        _string(block.get("kind"), f"{path}.content_blocks[{index}].kind")

    return Exercise(
        pack_id=pack_id,
        exercise_id=_string(raw.get("exercise_id"), f"{path}.exercise_id"),
        title=_string(raw.get("title"), f"{path}.title"),
        exam_variant=_enum(raw.get("exam_variant"), f"{path}.exam_variant", EXAM_VARIANTS),
        skill=_enum(raw.get("skill"), f"{path}.skill", SKILLS),
        part=_string(raw.get("part"), f"{path}.part"),
        task_type=_string(raw.get("task_type"), f"{path}.task_type"),
        difficulty=_enum(raw.get("difficulty"), f"{path}.difficulty", DIFFICULTIES),
        duration_seconds=_integer(raw.get("duration_seconds"), f"{path}.duration_seconds", minimum=1),
        question_count=_integer(raw.get("question_count"), f"{path}.question_count", minimum=1),
        import_version=_string(raw.get("import_version"), f"{path}.import_version"),
        copyright_status=_string(raw.get("copyright_status"), f"{path}.copyright_status"),
        content_blocks=content,
        source_refs=source_refs,
        media=media,
        response_fields=fields,
        marking_mode=marking_mode,
        exact_key=exact_key,
        answer_refs=answer_refs,
        private_only=_boolean(raw.get("private_only"), f"{path}.private_only"),
    )


def parse_bank_document(raw: object, *, bank_path: Path) -> BankDocument:
    """Parse and validate one bank document, raising field-specific errors."""

    document = _mapping(raw, "bank")
    version = _string(document.get("schema_version"), "bank.schema_version")
    if version != "bank.v1":
        _fail("bank.schema_version", "must equal 'bank.v1'")
    pack_id = _string(document.get("pack_id"), "bank.pack_id")
    parser = _mapping(document.get("parser"), "bank.parser")
    _string(parser.get("id"), "bank.parser.id")
    _string(parser.get("version"), "bank.parser.version")
    provenance = _mapping(document.get("provenance"), "bank.provenance")
    _string(provenance.get("publisher"), "bank.provenance.publisher")
    manifest_path = provenance.get("manifest_relative_path")
    if manifest_path is not None:
        validate_posix_relative_path(manifest_path, "bank.provenance.manifest_relative_path")
    exercise_items = _sequence(document.get("exercises"), "bank.exercises")
    exercises = tuple(
        _parse_exercise(item, f"bank.exercises[{index}]", pack_id)
        for index, item in enumerate(exercise_items)
    )
    if not exercises:
        _fail("bank.exercises", "must contain at least one exercise")
    ids = [exercise.exercise_id for exercise in exercises]
    if len(ids) != len(set(ids)):
        _fail("bank.exercises", "exercise_id values must be unique")
    return BankDocument(
        schema_version=version,
        pack_id=pack_id,
        generated_at=_timestamp(document.get("generated_at"), "bank.generated_at"),
        parser=_immutable_json(parser, "bank.parser"),
        private_only=_boolean(document.get("private_only"), "bank.private_only"),
        provenance=_immutable_json(provenance, "bank.provenance"),
        exercises=exercises,
    )


def parse_attempt_submission(raw: object) -> AttemptSubmission:
    """Parse the public attempt submission contract."""

    submission = _mapping(raw, "attempt")
    version = _string(submission.get("schema_version"), "attempt.schema_version")
    if version != "attempt.v1":
        _fail("attempt.schema_version", "must equal 'attempt.v1'")
    client_id = _string(submission.get("client_submission_id"), "attempt.client_submission_id")
    try:
        UUID(client_id)
    except ValueError:
        _fail("attempt.client_submission_id", "must be a UUID")
    answers_raw = _mapping(submission.get("answers"), "attempt.answers")
    answers: dict[str, str | tuple[str, ...]] = {}
    for key, value in answers_raw.items():
        field_id = _string(key, "attempt.answers.<key>")
        if isinstance(value, str):
            answers[field_id] = value
        else:
            values = _sequence(value, f"attempt.answers.{field_id}")
            answers[field_id] = tuple(
                _string(item, f"attempt.answers.{field_id}[{index}]", allow_empty=True)
                for index, item in enumerate(values)
            )
    return AttemptSubmission(
        schema_version=version,
        client_submission_id=client_id,
        exercise_id=_string(submission.get("exercise_id"), "attempt.exercise_id"),
        started_at=_timestamp(submission.get("started_at"), "attempt.started_at"),
        duration_seconds=_integer(submission.get("duration_seconds"), "attempt.duration_seconds", minimum=0),
        answers=MappingProxyType(answers),
        learner_notes=_string(submission.get("learner_notes", ""), "attempt.learner_notes", allow_empty=True),
    )
