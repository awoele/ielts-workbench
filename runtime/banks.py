"""Aggregate committed fixtures and private generated banks."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Any, Mapping

from .errors import DuplicateExerciseError, NotFoundError, ValidationError
from .models import Exercise, LoadedPack
from .settings import WorkspacePaths
from .validation import EXAM_VARIANTS, SKILLS, parse_bank_document, validate_posix_relative_path


@dataclass(frozen=True)
class ExerciseFilters:
    exam_variant: str | None = None
    skill: str | None = None
    part: str | None = None
    pack_id: str | None = None
    available_only: bool = True

    def __post_init__(self) -> None:
        if self.exam_variant is not None and self.exam_variant not in EXAM_VARIANTS:
            raise ValidationError(
                "exam_variant filter is invalid",
                fields={"exam_variant": "unsupported value"},
            )
        if self.skill is not None and self.skill not in SKILLS:
            raise ValidationError("skill filter is invalid", fields={"skill": "unsupported value"})


def _read_json(path: Path, label: str) -> Mapping[str, Any]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise ValidationError(f"{label} does not exist: {path}") from exc
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValidationError(f"cannot read {label} {path}: {exc}") from exc
    if not isinstance(raw, Mapping):
        raise ValidationError(f"{label} must contain a JSON object: {path}")
    return raw


class BankRepository:
    """In-memory index over validated bank documents."""

    def __init__(self, paths: WorkspacePaths, packs: tuple[LoadedPack, ...]) -> None:
        self.paths = paths
        self.packs = packs
        exercises: dict[str, Exercise] = {}
        pack_by_exercise: dict[str, LoadedPack] = {}
        pack_ids: set[str] = set()
        for pack in packs:
            if pack.pack_id in pack_ids:
                raise DuplicateExerciseError(f"duplicate pack_id: {pack.pack_id}")
            pack_ids.add(pack.pack_id)
            for exercise in pack.exercises:
                if exercise.exercise_id in exercises:
                    raise DuplicateExerciseError(
                        f"duplicate exercise_id across packs: {exercise.exercise_id}"
                    )
                exercises[exercise.exercise_id] = exercise
                pack_by_exercise[exercise.exercise_id] = pack
        self._exercises = MappingProxyType(exercises)
        self._pack_by_exercise = MappingProxyType(pack_by_exercise)

    @classmethod
    def load(cls, paths: WorkspacePaths) -> "BankRepository":
        candidates: list[tuple[Path, bool]] = []
        if paths.fixture_root.exists():
            candidates.extend((path, False) for path in paths.fixture_root.glob("*/bank.v1.json"))
        if paths.generated_root.exists():
            candidates.extend((path, True) for path in paths.generated_root.glob("*/bank.v1.json"))
        packs = tuple(
            cls._load_pack(paths, bank_path.resolve(), generated)
            for bank_path, generated in sorted(candidates, key=lambda item: str(item[0]).casefold())
        )
        return cls(paths, packs)

    @staticmethod
    def _load_pack(paths: WorkspacePaths, bank_path: Path, generated: bool) -> LoadedPack:
        raw = _read_json(bank_path, "bank")
        document = parse_bank_document(raw, bank_path=bank_path)
        expected_directory = bank_path.parent.name
        if document.pack_id != expected_directory:
            raise ValidationError(
                f"bank pack_id {document.pack_id!r} must match directory {expected_directory!r}"
            )
        pack_root = bank_path.parent
        resource_root = paths.private_root / document.pack_id if generated else pack_root
        manifest_value = document.provenance.get("manifest_relative_path")
        manifest_path: Path | None = None
        manifest: Mapping[str, Any] = MappingProxyType({})
        if manifest_value is not None:
            relative = validate_posix_relative_path(
                manifest_value, "bank.provenance.manifest_relative_path"
            )
            manifest_path = resource_root.joinpath(*relative.split("/"))
            if manifest_path.is_file():
                manifest = MappingProxyType(dict(_read_json(manifest_path, "pack manifest")))
        return LoadedPack(
            document=document,
            bank_path=bank_path,
            pack_root=pack_root,
            resource_root=resource_root,
            manifest_path=manifest_path,
            manifest=manifest,
            generated=generated,
        )

    def _is_available(self, exercise: Exercise) -> bool:
        if not exercise.public_resource_refs:
            return True
        from .resources import resolve_exercise_resource

        pack = self.pack_for(exercise.exercise_id)
        try:
            for reference in exercise.public_resource_refs:
                resolve_exercise_resource(self.paths, pack, exercise, reference.asset_id)
        except (FileNotFoundError, ValidationError):
            return False
        return True

    def list(self, filters: ExerciseFilters | None = None) -> tuple[Exercise, ...]:
        selected = filters or ExerciseFilters()
        results: list[Exercise] = []
        for exercise in self._exercises.values():
            if selected.exam_variant is not None:
                variants = {selected.exam_variant, "shared"}
                if exercise.exam_variant not in variants:
                    continue
            if selected.skill is not None and exercise.skill != selected.skill:
                continue
            if selected.part is not None and exercise.part != selected.part:
                continue
            if selected.pack_id is not None and exercise.pack_id != selected.pack_id:
                continue
            if selected.available_only and not self._is_available(exercise):
                continue
            results.append(exercise)
        return tuple(results)

    def get(self, exercise_id: str) -> Exercise:
        try:
            return self._exercises[exercise_id]
        except KeyError as exc:
            raise NotFoundError(f"exercise not found: {exercise_id}") from exc

    def pack_for(self, exercise_id: str) -> LoadedPack:
        try:
            return self._pack_by_exercise[exercise_id]
        except KeyError as exc:
            raise NotFoundError(f"exercise not found: {exercise_id}") from exc
