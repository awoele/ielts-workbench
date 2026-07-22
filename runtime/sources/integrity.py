"""Content integrity and path-safety helpers for private source packs."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .catalog import SourceAsset, SourceCatalog


class IntegrityError(RuntimeError):
    """Downloaded or indexed content does not match the committed lock."""


def safe_pack_path(pack_root: Path, relative_path: str) -> Path:
    root = pack_root.resolve()
    target = (root / Path(*relative_path.split("/"))).resolve()
    try:
        target.relative_to(root)
    except ValueError as error:
        raise IntegrityError("catalog asset path escapes the private pack") from error
    return target


def hash_file(path: Path) -> tuple[int, str]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(64 * 1024):
            size += len(chunk)
            digest.update(chunk)
    return size, digest.hexdigest()


def has_expected_magic(prefix: bytes, media_type: str) -> bool:
    if media_type == "application/pdf":
        return prefix.startswith(b"%PDF-")
    if media_type == "audio/mpeg":
        return prefix.startswith(b"ID3") or (
            len(prefix) >= 2 and prefix[0] == 0xFF and prefix[1] & 0xE0 == 0xE0
        )
    return False


def verify_file(path: Path, asset: SourceAsset) -> tuple[int, str]:
    try:
        with path.open("rb") as stream:
            prefix = stream.read(16)
    except OSError as error:
        raise IntegrityError(f"cannot read asset {asset.asset_id}: {error}") from error
    if not has_expected_magic(prefix, asset.media_type):
        raise IntegrityError(f"asset {asset.asset_id} has invalid {asset.media_type} magic")
    size, digest = hash_file(path)
    if size != asset.bytes:
        raise IntegrityError(
            f"asset {asset.asset_id} byte count changed: expected {asset.bytes}, observed {size}"
        )
    if digest != asset.sha256:
        raise IntegrityError(
            f"asset {asset.asset_id} SHA-256 changed: expected {asset.sha256}, observed {digest}"
        )
    return size, digest


def canonical_json_bytes(value: object) -> bytes:
    return (
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode("utf-8")


def validate_manifest_against_catalog(
    catalog: SourceCatalog, manifest: Mapping[str, Any]
) -> None:
    if manifest.get("schema_version") != "pack-manifest.v1":
        raise IntegrityError("manifest schema_version is not pack-manifest.v1")
    if manifest.get("pack_id") != catalog.pack_id:
        raise IntegrityError("manifest pack_id does not match the catalog")
    if manifest.get("catalog_id") != catalog.catalog_id:
        raise IntegrityError("manifest catalog_id does not match the catalog")
    raw_assets = manifest.get("assets")
    if not isinstance(raw_assets, list):
        raise IntegrityError("manifest assets must be an array")
    by_id: dict[str, Mapping[str, Any]] = {}
    for raw in raw_assets:
        if not isinstance(raw, Mapping) or not isinstance(raw.get("asset_id"), str):
            raise IntegrityError("manifest contains an invalid asset record")
        asset_id = raw["asset_id"]
        if asset_id in by_id:
            raise IntegrityError("manifest asset IDs must be unique")
        by_id[asset_id] = raw
    if set(by_id) != {asset.asset_id for asset in catalog.assets}:
        raise IntegrityError("manifest asset set does not exactly match the catalog")
    for asset in catalog.assets:
        observed = by_id[asset.asset_id]
        expected = {
            "relative_path": asset.relative_path,
            "media_type": asset.media_type,
            "role": asset.role,
            "bytes": asset.bytes,
            "sha256": asset.sha256,
            "observed_bytes": asset.bytes,
            "observed_sha256": asset.sha256,
            "source_url": asset.url,
            "final_url": asset.url,
            "integrity_status": "verified",
        }
        for field, value in expected.items():
            if observed.get(field) != value:
                raise IntegrityError(
                    f"manifest {asset.asset_id}.{field} does not match the locked catalog"
                )
