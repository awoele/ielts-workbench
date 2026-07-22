"""Resolve only manifest-authorized resources contained by a pack root."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .errors import ResourceUnavailableError, UnsafePathError, ValidationError
from .models import AnswerRef, Exercise, LoadedPack, MediaRef
from .settings import WorkspacePaths
from .validation import validate_posix_relative_path


@dataclass(frozen=True)
class ResolvedResource:
    path: Path
    media_type: str
    size: int
    filename: str


def _contained(candidate: Path, root: Path) -> bool:
    try:
        candidate.relative_to(root)
    except ValueError:
        return False
    return True


def _manifest_assets(manifest: Mapping[str, Any]) -> dict[str, Mapping[str, Any]]:
    raw_assets = manifest.get("assets", [])
    if not isinstance(raw_assets, Sequence) or isinstance(raw_assets, (str, bytes, bytearray)):
        raise ValidationError("pack manifest assets must be an array")
    assets: dict[str, Mapping[str, Any]] = {}
    for index, raw in enumerate(raw_assets):
        if not isinstance(raw, Mapping):
            raise ValidationError(f"pack manifest assets[{index}] must be an object")
        asset_id = raw.get("asset_id")
        if not isinstance(asset_id, str) or not asset_id:
            raise ValidationError(f"pack manifest assets[{index}].asset_id is invalid")
        if asset_id in assets:
            raise ValidationError(f"duplicate asset_id in pack manifest: {asset_id}")
        assets[asset_id] = raw
    return assets


def _referenced_asset(
    exercise: Exercise, asset_id: str, include_answer_refs: bool
) -> MediaRef | AnswerRef:
    for reference in exercise.public_resource_refs:
        if reference.asset_id == asset_id:
            return reference
    if include_answer_refs:
        for reference in exercise.answer_refs:
            if reference.asset_id == asset_id:
                return reference
    raise ResourceUnavailableError(f"exercise does not expose resource: {asset_id}")


def resolve_exercise_resource(
    paths: WorkspacePaths,
    pack: LoadedPack,
    exercise: Exercise,
    asset_id: str,
    *,
    include_answer_refs: bool = False,
) -> ResolvedResource:
    """Resolve one exact exercise/manifest asset without accepting client paths."""

    del paths  # The loaded pack already carries its verified workspace roots.
    if exercise.pack_id != pack.pack_id:
        raise ValidationError("exercise does not belong to the supplied pack")
    reference = _referenced_asset(exercise, asset_id, include_answer_refs)
    relative = validate_posix_relative_path(
        reference.relative_path, f"exercise resource {asset_id}.relative_path"
    )
    assets = _manifest_assets(pack.manifest)
    manifest_asset = assets.get(asset_id)
    if manifest_asset is None:
        raise ResourceUnavailableError(f"resource is absent from pack manifest: {asset_id}")
    manifest_path_value = manifest_asset.get("relative_path")
    manifest_relative = validate_posix_relative_path(
        manifest_path_value, f"manifest asset {asset_id}.relative_path"
    )
    if manifest_relative != relative:
        raise ResourceUnavailableError(f"resource path does not match pack manifest: {asset_id}")
    manifest_media_type = manifest_asset.get("media_type")
    if not isinstance(manifest_media_type, str) or manifest_media_type != reference.media_type:
        raise ResourceUnavailableError(f"resource media type does not match pack manifest: {asset_id}")

    try:
        root = pack.resource_root.resolve(strict=True)
        candidate = pack.resource_root.joinpath(*relative.split("/")).resolve(strict=True)
    except FileNotFoundError as exc:
        raise ResourceUnavailableError(f"resource file is unavailable: {asset_id}") from exc
    if not _contained(candidate, root):
        raise UnsafePathError(f"resource escapes its pack root: {asset_id}")
    if not candidate.is_file():
        raise ResourceUnavailableError(f"resource is not a regular file: {asset_id}")
    size = candidate.stat().st_size
    expected_size = manifest_asset.get("bytes")
    if expected_size is not None and (type(expected_size) is not int or expected_size != size):
        raise ResourceUnavailableError(f"resource byte count does not match manifest: {asset_id}")
    expected_sha256 = manifest_asset.get("sha256")
    if expected_sha256 is not None:
        if (
            not isinstance(expected_sha256, str)
            or len(expected_sha256) != 64
            or any(character not in "0123456789abcdef" for character in expected_sha256)
        ):
            raise ResourceUnavailableError(f"resource SHA-256 is invalid in manifest: {asset_id}")
        from .sources.integrity import hash_file

        _, observed_sha256 = hash_file(candidate)
        if observed_sha256 != expected_sha256:
            raise ResourceUnavailableError(f"resource SHA-256 does not match manifest: {asset_id}")
    return ResolvedResource(
        path=candidate,
        media_type=reference.media_type,
        size=size,
        filename=candidate.name,
    )
