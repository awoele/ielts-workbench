from __future__ import annotations

import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def is_ignored(relative_path: str) -> bool:
    completed = subprocess.run(
        ["git", "check-ignore", "-q", "--", relative_path],
        cwd=ROOT,
        check=False,
    )
    if completed.returncode not in (0, 1):
        raise RuntimeError(f"git check-ignore failed for {relative_path}")
    return completed.returncode == 0


class GitBoundaryTests(unittest.TestCase):
    def test_private_and_generated_content_is_ignored(self) -> None:
        ignored = (
            "private-materials/official/example-pack/audio.mp3",
            "private-materials/official/example-pack/question.pdf",
            "data/generated/example-pack/bank.v1.json",
            "data/history/attempts.v1.jsonl",
            "app/dist/main.js",
            "app/node_modules/typescript/package.json",
            "download.part",
        )
        for path in ignored:
            with self.subTest(path=path):
                self.assertTrue(is_ignored(path))

    def test_reusable_sources_and_keep_files_are_not_ignored(self) -> None:
        tracked = (
            "private-materials/official/.gitkeep",
            "data/generated/.gitkeep",
            "data/history/.gitkeep",
            "data/fixtures/synthetic-four-skill-v1/bank.v1.json",
            "data/schemas/bank.v1.schema.json",
            "app/src/main.ts",
        )
        for path in tracked:
            with self.subTest(path=path):
                self.assertFalse(is_ignored(path))


if __name__ == "__main__":
    unittest.main()
