"""Workspace path resolution that never depends on the process CWD."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class WorkspacePaths:
    root: Path
    fixture_root: Path
    generated_root: Path
    private_root: Path
    history_file: Path
    app_root: Path
    app_dist: Path

    @classmethod
    def from_project_root(cls, root: Path | str) -> "WorkspacePaths":
        resolved = Path(root).expanduser().resolve()
        return cls(
            root=resolved,
            fixture_root=resolved / "data" / "fixtures",
            generated_root=resolved / "data" / "generated",
            private_root=resolved / "private-materials" / "official",
            history_file=resolved / "data" / "history" / "attempts.v1.jsonl",
            app_root=resolved / "app",
            app_dist=resolved / "app" / "dist",
        )

    @classmethod
    def default(cls) -> "WorkspacePaths":
        override = os.environ.get("IELTS_WORKBENCH_ROOT")
        root = Path(override) if override else Path(__file__).resolve().parents[1]
        return cls.from_project_root(root)
