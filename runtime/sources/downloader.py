"""Atomic, no-redirect downloader for exact catalog assets."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .catalog import SourceAsset, SourceCatalog
from .integrity import (
    IntegrityError,
    canonical_json_bytes,
    hash_file,
    has_expected_magic,
    safe_pack_path,
    verify_file,
)


TOOL_ID = "runtime.sources.official_samples"
TOOL_VERSION = "1.0.0"


class DownloadError(RuntimeError):
    """The transport failed or returned an unsafe response."""


class Transport(Protocol):
    def open(self, url: str): ...


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, file_pointer, code, message, headers, new_url):
        return None


class UrllibTransport:
    """Small standard-library transport that deliberately refuses redirects."""

    def __init__(self, *, timeout_seconds: float = 30.0) -> None:
        self.timeout_seconds = timeout_seconds
        self._opener = build_opener(_NoRedirectHandler())

    def open(self, url: str):
        request = Request(
            url,
            headers={
                "User-Agent": "Local-IELTS-Workbench/1.0 (private personal study)",
                "Accept": "application/pdf,audio/mpeg",
            },
        )
        return self._opener.open(request, timeout=self.timeout_seconds)


@dataclass(frozen=True)
class SyncLimits:
    pdf_bytes: int = 10 * 1024 * 1024
    mp3_bytes: int = 20 * 1024 * 1024
    pack_bytes: int = 100 * 1024 * 1024

    def for_asset(self, asset: SourceAsset) -> int:
        return self.pdf_bytes if asset.media_type == "application/pdf" else self.mp3_bytes


@dataclass(frozen=True)
class SyncResult:
    pack_id: str
    manifest_path: Path
    downloaded: int
    reused: int
    changed: int
    total_bytes: int

    def as_dict(self) -> dict[str, object]:
        return {
            "pack_id": self.pack_id,
            "downloaded": self.downloaded,
            "reused": self.reused,
            "changed": self.changed,
            "total_bytes": self.total_bytes,
            "manifest_path": str(self.manifest_path),
        }


def _now_text(now: str | None) -> str:
    if now is not None:
        return now
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _header(response, name: str) -> str | None:
    headers = getattr(response, "headers", {})
    value = headers.get(name) if hasattr(headers, "get") else None
    return None if value is None else str(value)


def _final_url(response) -> str:
    value = getattr(response, "final_url", None)
    if value is None and hasattr(response, "geturl"):
        value = response.geturl()
    return str(value or "")


def _status(response) -> int:
    value = getattr(response, "status", None)
    if value is None and hasattr(response, "getcode"):
        value = response.getcode()
    return int(value or 0)


def _quarantine(
    pack_root: Path, source: Path, asset: SourceAsset, *, reason: str
) -> Path:
    _, digest = hash_file(source)
    quarantine_root = pack_root / "quarantine"
    quarantine_root.mkdir(parents=True, exist_ok=True)
    suffix = Path(asset.relative_path).suffix
    stem = f"{asset.asset_id}.{digest[:16]}.{reason}"
    destination = quarantine_root / f"{stem}{suffix}"
    counter = 2
    while destination.exists():
        existing_size, existing_hash = hash_file(destination)
        source_size, source_hash = hash_file(source)
        if (existing_size, existing_hash) == (source_size, source_hash):
            source.unlink()
            return destination
        destination = quarantine_root / f"{stem}-{counter}{suffix}"
        counter += 1
    os.replace(source, destination)
    return destination


def _download_to_part(
    catalog: SourceCatalog,
    asset: SourceAsset,
    part_path: Path,
    *,
    transport: Transport,
    byte_limit: int,
) -> dict[str, object]:
    catalog.validate_download_url(asset.url)
    if part_path.exists():
        part_path.unlink()
    try:
        response = transport.open(asset.url)
        with response:
            status = _status(response)
            final_url = _final_url(response)
            if 300 <= status < 400 or final_url != asset.url:
                raise DownloadError("redirects are forbidden for locked source assets")
            if status != 200:
                raise DownloadError(f"source returned HTTP {status}")
            content_type = (_header(response, "Content-Type") or "").split(";", 1)[0].strip().lower()
            if content_type != asset.media_type:
                raise DownloadError(
                    f"asset {asset.asset_id} content type changed: {content_type or 'missing'}"
                )
            observed = 0
            prefix = bytearray()
            digest = __import__("hashlib").sha256()
            part_path.parent.mkdir(parents=True, exist_ok=True)
            with part_path.open("xb") as output:
                while chunk := response.read(64 * 1024):
                    observed += len(chunk)
                    if observed > byte_limit:
                        raise IntegrityError(
                            f"asset {asset.asset_id} exceeds its configured size limit"
                        )
                    if len(prefix) < 16:
                        prefix.extend(chunk[: 16 - len(prefix)])
                    digest.update(chunk)
                    output.write(chunk)
                output.flush()
                os.fsync(output.fileno())
            observed_hash = digest.hexdigest()
            if not has_expected_magic(bytes(prefix), asset.media_type):
                raise IntegrityError(
                    f"asset {asset.asset_id} has invalid {asset.media_type} magic"
                )
            if observed != asset.bytes or observed_hash != asset.sha256:
                raise IntegrityError(
                    f"asset {asset.asset_id} changed upstream: "
                    f"expected {asset.bytes}/{asset.sha256}, observed {observed}/{observed_hash}"
                )
            return {
                "final_url": final_url,
                "response_content_type": content_type,
                "last_modified": _header(response, "Last-Modified"),
                "observed_bytes": observed,
                "observed_sha256": observed_hash,
            }
    except IntegrityError:
        raise
    except DownloadError:
        if part_path.exists():
            part_path.unlink()
        raise
    except (OSError, HTTPError, URLError, TimeoutError) as error:
        if part_path.exists():
            part_path.unlink()
        raise DownloadError(f"failed to download {asset.asset_id}: {error}") from error
    except Exception as error:
        if part_path.exists():
            part_path.unlink()
        raise DownloadError(f"failed to download {asset.asset_id}: {error}") from error


def _manifest_asset(
    asset: SourceAsset,
    *,
    retrieved_at: str,
    action: str,
    response_metadata: dict[str, object] | None,
) -> dict[str, object]:
    metadata = response_metadata or {
        "final_url": asset.url,
        "response_content_type": asset.media_type,
        "last_modified": None,
        "observed_bytes": asset.bytes,
        "observed_sha256": asset.sha256,
    }
    return {
        "asset_id": asset.asset_id,
        "bytes": asset.bytes,
        "final_url": metadata["final_url"],
        "integrity_status": "verified",
        "last_modified": metadata["last_modified"],
        "media_type": asset.media_type,
        "observed_bytes": metadata["observed_bytes"],
        "observed_sha256": metadata["observed_sha256"],
        "relative_path": asset.relative_path,
        "response_content_type": metadata["response_content_type"],
        "retrieved_at": retrieved_at,
        "role": asset.role,
        "sha256": asset.sha256,
        "source_url": asset.url,
        "sync_action": action,
    }


def _write_manifest(
    catalog: SourceCatalog,
    pack_root: Path,
    assets: list[dict[str, object]],
    *,
    created_at: str,
) -> Path:
    manifest = {
        "schema_version": "pack-manifest.v1",
        "pack_id": catalog.pack_id,
        "catalog_id": catalog.catalog_id,
        "created_at": created_at,
        "generator": {"id": TOOL_ID, "version": TOOL_VERSION},
        "usage": {
            "copyright_status": "official_sample",
            "private_only": True,
            "personal_use_only": catalog.usage.personal_use_only,
            "non_commercial_only": catalog.usage.non_commercial_only,
            "credit_required": catalog.usage.credit_required,
            "redistribution_allowed": catalog.usage.redistribution_allowed,
            "modification_allowed": catalog.usage.modification_allowed,
            "note": catalog.usage.note,
        },
        "assets": assets,
    }
    path = pack_root / "pack.manifest.json"
    part = pack_root / "pack.manifest.json.part"
    part.write_bytes(canonical_json_bytes(manifest))
    os.replace(part, path)
    return path


def sync_catalog_to_directory(
    catalog: SourceCatalog,
    pack_root: Path | str,
    *,
    transport: Transport | None = None,
    refresh: bool = False,
    limits: SyncLimits = SyncLimits(),
    now: str | None = None,
) -> SyncResult:
    """Synchronize one locked catalog without ever silently replacing drift."""

    destination = Path(pack_root).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    if sum(asset.bytes for asset in catalog.assets) > limits.pack_bytes:
        raise IntegrityError("catalog exceeds the configured pack size limit")
    for asset in catalog.assets:
        if asset.bytes > limits.for_asset(asset):
            raise IntegrityError(f"asset {asset.asset_id} exceeds its configured size limit")

    active_transport = transport or UrllibTransport()
    retrieved_at = _now_text(now)
    downloaded = reused = changed = total_bytes = 0
    manifest_assets: list[dict[str, object]] = []

    for asset in catalog.assets:
        target = safe_pack_path(destination, asset.relative_path)
        part = target.with_name(target.name + ".part")
        local_matches = False
        if target.exists():
            try:
                verify_file(target, asset)
                local_matches = True
            except IntegrityError:
                _quarantine(destination, target, asset, reason="local-mismatch")
                changed += 1

        response_metadata: dict[str, object] | None = None
        if local_matches and not refresh:
            action = "reused"
            reused += 1
        else:
            try:
                response_metadata = _download_to_part(
                    catalog,
                    asset,
                    part,
                    transport=active_transport,
                    byte_limit=min(limits.for_asset(asset), limits.pack_bytes - total_bytes),
                )
            except IntegrityError:
                if part.exists():
                    _quarantine(destination, part, asset, reason="upstream-mismatch")
                raise
            if local_matches:
                part.unlink()
                action = "reused"
                reused += 1
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                os.replace(part, target)
                action = "downloaded"
                downloaded += 1

        total_bytes += asset.bytes
        manifest_assets.append(
            _manifest_asset(
                asset,
                retrieved_at=retrieved_at,
                action=action,
                response_metadata=response_metadata,
            )
        )

    manifest_path = _write_manifest(
        catalog, destination, manifest_assets, created_at=retrieved_at
    )
    return SyncResult(
        pack_id=catalog.pack_id,
        manifest_path=manifest_path,
        downloaded=downloaded,
        reused=reused,
        changed=changed,
        total_bytes=total_bytes,
    )
