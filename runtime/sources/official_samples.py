"""Orchestrate official sample synchronization and conservative indexing."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .catalog import SourceCatalog, catalog_fingerprint, load_source_catalog
from .downloader import SyncLimits, Transport, sync_catalog_to_directory
from .integrity import (
    canonical_json_bytes,
    validate_manifest_against_catalog,
)
from .parsers.ielts_org_academic_2023 import ALL_TASKS, IndexedTask


CATALOG_RELATIVE_PATH = Path(
    "data/source-catalogs/ielts-org-academic-samples-2023.v1.json"
)
PARSER_ID = "ielts-org-academic-2023-static-pages"
PARSER_VERSION = "1.0.0"


@dataclass(frozen=True)
class OfficialSyncSummary:
    pack_id: str
    downloaded: int
    reused: int
    changed: int
    total_bytes: int
    manifest_path: Path
    bank_path: Path

    def as_dict(self) -> dict[str, object]:
        return {
            "pack_id": self.pack_id,
            "downloaded": self.downloaded,
            "reused": self.reused,
            "changed": self.changed,
            "total_bytes": self.total_bytes,
            "manifest_path": str(self.manifest_path),
            "bank_path": str(self.bank_path),
        }


def load_official_catalog(project_root: Path | str) -> SourceCatalog:
    catalog = load_source_catalog(Path(project_root) / CATALOG_RELATIVE_PATH)
    if catalog.catalog_id != "ielts-org-academic-samples-2023-v1":
        raise ValueError("unexpected official source catalog ID")
    if len(catalog.assets) != 18:
        raise ValueError("official source catalog must contain exactly 18 locked assets")
    return catalog


def _fields(task: IndexedTask) -> list[dict[str, object]]:
    if task.skill == "writing":
        return [
            {
                "field_id": "essay",
                "label": "Response",
                "kind": "long_text",
                "required": True,
                "options": [],
            }
        ]
    if task.skill == "speaking":
        return [
            {
                "field_id": "notes",
                "label": "Preparation notes",
                "kind": "long_text",
                "required": False,
                "options": [],
            },
            {
                "field_id": "transcript",
                "label": "Transcript or speaking notes",
                "kind": "long_text",
                "required": True,
                "options": [],
            },
        ]
    return [
        {
            "field_id": f"response_{index}",
            "label": f"Answer {index}",
            "kind": "short_text",
            "required": False,
            "options": [],
        }
        for index in range(1, task.question_count + 1)
    ]


def _resource(catalog: SourceCatalog, asset_id: str, task: IndexedTask) -> dict[str, object]:
    asset = catalog.asset(asset_id)
    resource: dict[str, object] = {
        "asset_id": asset.asset_id,
        "relative_path": asset.relative_path,
        "media_type": asset.media_type,
        "role": asset.role,
    }
    if asset.media_type == "application/pdf":
        resource["page_start"] = task.page_start
        resource["page_end"] = task.page_end
    return resource


def _exercise(catalog: SourceCatalog, task: IndexedTask) -> dict[str, object]:
    marking_mode = "coach_review" if task.skill in {"writing", "speaking"} else "self_review"
    return {
        "exercise_id": f"official.ielts-org-2023.{task.skill}.{task.slug}.v1",
        "title": f"Official sample — {task.title}",
        "exam_variant": task.exam_variant,
        "skill": task.skill,
        "part": task.part,
        "task_type": task.task_type,
        "difficulty": "unspecified",
        "duration_seconds": task.duration_seconds,
        "question_count": task.question_count,
        "import_version": PARSER_VERSION,
        "copyright_status": "official_sample",
        "content_blocks": [
            {
                "kind": "instructions",
                "text": "Open the locked local official PDF at the listed page range. The copyrighted task text is not copied into this index.",
            },
            {
                "kind": "source_locator",
                "page_start": task.page_start,
                "page_end": task.page_end,
            },
        ],
        "source_refs": [_resource(catalog, task.document_asset_id, task)],
        "media": (
            []
            if task.audio_asset_id is None
            else [_resource(catalog, task.audio_asset_id, task)]
        ),
        "response_schema": {"fields": _fields(task)},
        "marking": {"mode": marking_mode, "answer_refs": []},
        "private_only": True,
    }


def build_official_bank(
    catalog: SourceCatalog,
    manifest: dict[str, Any],
    output_path: Path | str,
) -> dict[str, Any]:
    """Build a deterministic page-range index only after all hashes verify."""

    validate_manifest_against_catalog(catalog, manifest)
    bank: dict[str, Any] = {
        "schema_version": "bank.v1",
        "pack_id": catalog.pack_id,
        "generated_at": catalog.verified_at,
        "parser": {
            "id": PARSER_ID,
            "version": PARSER_VERSION,
            "catalog_fingerprint": catalog_fingerprint(catalog),
        },
        "private_only": True,
        "provenance": {
            "publisher": catalog.publisher,
            "catalog_id": catalog.catalog_id,
            "catalog_fingerprint": catalog_fingerprint(catalog),
            "manifest_relative_path": "pack.manifest.json",
            "asset_sha256": {
                asset.asset_id: asset.sha256 for asset in catalog.assets
            },
        },
        "exercises": [_exercise(catalog, task) for task in ALL_TASKS],
    }
    target = Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    part.write_bytes(canonical_json_bytes(bank))
    os.replace(part, target)
    return bank


def sync_official_samples(
    *,
    paths=None,
    refresh: bool = False,
    transport: Transport | None = None,
    limits: SyncLimits = SyncLimits(),
    now: str | None = None,
) -> OfficialSyncSummary:
    """Public CLI adapter: download privately, verify, then build the local index."""

    if paths is None:
        from runtime.settings import WorkspacePaths

        paths = WorkspacePaths.default()
    catalog = load_official_catalog(paths.root)
    pack_root = paths.private_root / catalog.pack_id
    download = sync_catalog_to_directory(
        catalog,
        pack_root,
        transport=transport,
        refresh=refresh,
        limits=limits,
        now=now,
    )
    manifest = json.loads(download.manifest_path.read_text(encoding="utf-8"))
    bank_path = paths.generated_root / catalog.pack_id / "bank.v1.json"
    build_official_bank(catalog, manifest, bank_path)
    return OfficialSyncSummary(
        pack_id=catalog.pack_id,
        downloaded=download.downloaded,
        reused=download.reused,
        changed=download.changed,
        total_bytes=download.total_bytes,
        manifest_path=download.manifest_path,
        bank_path=bank_path,
    )
