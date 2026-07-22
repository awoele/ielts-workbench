"""Strict parser for committed, hash-locked source catalogs."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import unquote, urlsplit


class CatalogError(ValueError):
    """A source catalog is invalid or a URL is outside its exact allowlist."""


@dataclass(frozen=True)
class CatalogUsage:
    personal_use_only: bool
    non_commercial_only: bool
    credit_required: bool
    redistribution_allowed: bool
    modification_allowed: bool
    note: str


@dataclass(frozen=True)
class SourceAsset:
    asset_id: str
    url: str
    bytes: int
    sha256: str
    media_type: str
    role: str
    relative_path: str


@dataclass(frozen=True)
class SourceCatalog:
    schema_version: str
    catalog_id: str
    pack_id: str
    version: str
    verified_at: str
    publisher: str
    landing_url: str
    terms_url: str
    usage: CatalogUsage
    assets: tuple[SourceAsset, ...]

    @property
    def allowed_urls(self) -> frozenset[str]:
        return frozenset(asset.url for asset in self.assets)

    def asset(self, asset_id: str) -> SourceAsset:
        for asset in self.assets:
            if asset.asset_id == asset_id:
                return asset
        raise CatalogError(f"unknown catalog asset: {asset_id}")

    def validate_download_url(self, url: str) -> None:
        _validate_source_url(url)
        if url not in self.allowed_urls:
            raise CatalogError("URL is not an exact member of the locked catalog")


def _object(value: object, path: str) -> Mapping[str, Any]:
    if not isinstance(value, Mapping):
        raise CatalogError(f"{path} must be an object")
    return value


def _array(value: object, path: str) -> Sequence[Any]:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes, bytearray)):
        raise CatalogError(f"{path} must be an array")
    return value


def _text(value: object, path: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise CatalogError(f"{path} must be a non-empty string")
    return value


def _boolean(value: object, path: str) -> bool:
    if type(value) is not bool:
        raise CatalogError(f"{path} must be a boolean")
    return value


def _positive_integer(value: object, path: str) -> int:
    if type(value) is not int or value < 1:
        raise CatalogError(f"{path} must be a positive integer")
    return value


def _timestamp(value: object, path: str) -> str:
    text = _text(value, path)
    normalized = text[:-1] + "+00:00" if text.endswith("Z") else text
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as error:
        raise CatalogError(f"{path} must be an ISO-8601 timestamp") from error
    if parsed.tzinfo is None:
        raise CatalogError(f"{path} must include a timezone")
    return text


def _relative_path(value: object, path: str) -> str:
    text = _text(value, path)
    if "\\" in text or unquote(text) != text:
        raise CatalogError(f"{path} must be an unencoded POSIX relative path")
    split = urlsplit(text)
    if split.scheme or split.netloc or split.query or split.fragment:
        raise CatalogError(f"{path} must be a plain relative path")
    if text.startswith("/") or re.match(r"^[A-Za-z]:", text):
        raise CatalogError(f"{path} cannot be absolute")
    pure = PurePosixPath(text)
    if str(pure) != text or any(part in {"", ".", ".."} for part in pure.parts):
        raise CatalogError(f"{path} cannot traverse or contain non-normalized segments")
    return text


def _validate_source_url(url: str) -> None:
    try:
        split = urlsplit(url)
        port = split.port
    except ValueError as error:
        raise CatalogError("source URL has an invalid port") from error
    if split.scheme != "https":
        raise CatalogError("source URL must use HTTPS")
    if split.hostname != "ielts.org" or port not in {None, 443}:
        raise CatalogError("source URL host must be exactly ielts.org on the default port")
    if split.username is not None or split.password is not None:
        raise CatalogError("source URL credentials are forbidden")
    if split.query or split.fragment:
        raise CatalogError("source URL query strings and fragments are forbidden")
    if not split.path.startswith("/cdn/") or unquote(split.path) != split.path:
        raise CatalogError("source URL path must be an unencoded path under /cdn/")


def _parse_usage(value: object) -> CatalogUsage:
    raw = _object(value, "catalog.usage")
    return CatalogUsage(
        personal_use_only=_boolean(
            raw.get("personal_use_only"), "catalog.usage.personal_use_only"
        ),
        non_commercial_only=_boolean(
            raw.get("non_commercial_only"), "catalog.usage.non_commercial_only"
        ),
        credit_required=_boolean(
            raw.get("credit_required"), "catalog.usage.credit_required"
        ),
        redistribution_allowed=_boolean(
            raw.get("redistribution_allowed"),
            "catalog.usage.redistribution_allowed",
        ),
        modification_allowed=_boolean(
            raw.get("modification_allowed"), "catalog.usage.modification_allowed"
        ),
        note=_text(raw.get("note"), "catalog.usage.note"),
    )


def _parse_asset(value: object, index: int) -> SourceAsset:
    path = f"catalog.assets[{index}]"
    raw = _object(value, path)
    asset_id = _text(raw.get("asset_id"), f"{path}.asset_id")
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]*", asset_id):
        raise CatalogError(f"{path}.asset_id must be a lowercase stable identifier")
    url = _text(raw.get("url"), f"{path}.url")
    _validate_source_url(url)
    media_type = _text(raw.get("media_type"), f"{path}.media_type")
    if media_type not in {"application/pdf", "audio/mpeg"}:
        raise CatalogError(f"{path}.media_type is unsupported")
    relative_path = _relative_path(raw.get("relative_path"), f"{path}.relative_path")
    expected_suffix = ".pdf" if media_type == "application/pdf" else ".mp3"
    if not relative_path.lower().endswith(expected_suffix):
        raise CatalogError(f"{path}.relative_path does not match {media_type}")
    sha256 = _text(raw.get("sha256"), f"{path}.sha256")
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        raise CatalogError(f"{path}.sha256 must be a lowercase SHA-256")
    return SourceAsset(
        asset_id=asset_id,
        url=url,
        bytes=_positive_integer(raw.get("bytes"), f"{path}.bytes"),
        sha256=sha256,
        media_type=media_type,
        role=_text(raw.get("role"), f"{path}.role"),
        relative_path=relative_path,
    )


def parse_source_catalog(value: object) -> SourceCatalog:
    """Parse a catalog and enforce exact URL/path/hash invariants."""

    raw = _object(value, "catalog")
    version = _text(raw.get("schema_version"), "catalog.schema_version")
    if version != "source-catalog.v1":
        raise CatalogError("catalog.schema_version must equal source-catalog.v1")
    assets = tuple(
        _parse_asset(asset, index)
        for index, asset in enumerate(_array(raw.get("assets"), "catalog.assets"))
    )
    if not assets:
        raise CatalogError("catalog.assets must not be empty")
    for field, values in (
        ("asset_id", [asset.asset_id for asset in assets]),
        ("url", [asset.url for asset in assets]),
        ("relative_path", [asset.relative_path for asset in assets]),
    ):
        if len(values) != len(set(values)):
            raise CatalogError(f"catalog asset {field} values must be unique")
    return SourceCatalog(
        schema_version=version,
        catalog_id=_text(raw.get("catalog_id"), "catalog.catalog_id"),
        pack_id=_text(raw.get("pack_id"), "catalog.pack_id"),
        version=_text(raw.get("version"), "catalog.version"),
        verified_at=_timestamp(raw.get("verified_at"), "catalog.verified_at"),
        publisher=_text(raw.get("publisher"), "catalog.publisher"),
        landing_url=_text(raw.get("landing_url"), "catalog.landing_url"),
        terms_url=_text(raw.get("terms_url"), "catalog.terms_url"),
        usage=_parse_usage(raw.get("usage")),
        assets=assets,
    )


def load_source_catalog(path: Path | str) -> SourceCatalog:
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise CatalogError(f"cannot read source catalog {path}: {error}") from error
    return parse_source_catalog(raw)


def catalog_fingerprint(catalog: SourceCatalog) -> str:
    """Return a deterministic fingerprint of every locked download attribute."""

    payload = {
        "catalog_id": catalog.catalog_id,
        "version": catalog.version,
        "assets": [
            {
                "asset_id": asset.asset_id,
                "url": asset.url,
                "bytes": asset.bytes,
                "sha256": asset.sha256,
                "media_type": asset.media_type,
                "role": asset.role,
                "relative_path": asset.relative_path,
            }
            for asset in catalog.assets
        ],
    }
    encoded = json.dumps(
        payload, ensure_ascii=True, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()
