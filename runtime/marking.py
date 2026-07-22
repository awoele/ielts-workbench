"""Conservative, exact-only marking for trusted answer keys."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from types import MappingProxyType

from .models import ExactAnswer, Exercise, ObjectiveScore


def _normalize(value: str, *, case_sensitive: bool) -> str:
    normalized = re.sub(r"\s+", " ", value.strip())
    return normalized if case_sensitive else normalized.casefold()


def _matches_text(answer: object, key: ExactAnswer) -> bool:
    if not isinstance(answer, str):
        return False
    normalized = _normalize(answer, case_sensitive=key.case_sensitive)
    return normalized in {
        _normalize(accepted, case_sensitive=key.case_sensitive) for accepted in key.accepted
    }


def _matches_set(answer: object, key: ExactAnswer) -> bool:
    if not isinstance(answer, Sequence) or isinstance(answer, (str, bytes, bytearray)):
        return False
    if not all(isinstance(item, str) for item in answer):
        return False
    actual = {_normalize(item, case_sensitive=key.case_sensitive) for item in answer}
    expected = {
        _normalize(accepted, case_sensitive=key.case_sensitive) for accepted in key.accepted
    }
    return actual == expected


def score_attempt(
    exercise: Exercise,
    answers: Mapping[str, str | Sequence[str]],
) -> ObjectiveScore | None:
    """Score only exercises with an explicit, trusted exact key."""

    if exercise.marking_mode != "objective" or not exercise.exact_key:
        return None
    field_by_id = {field.field_id: field for field in exercise.response_fields}
    results: dict[str, bool] = {}
    for field_id, key in exercise.exact_key.items():
        field = field_by_id[field_id]
        answer = answers.get(field_id)
        if field.kind == "multi_choice":
            results[field_id] = _matches_set(answer, key)
        else:
            results[field_id] = _matches_text(answer, key)
    answered_items = len(results)
    correct_items = sum(results.values())
    return ObjectiveScore(
        answered_items=answered_items,
        correct_items=correct_items,
        accuracy=correct_items / answered_items,
        item_results=MappingProxyType(results),
    )
