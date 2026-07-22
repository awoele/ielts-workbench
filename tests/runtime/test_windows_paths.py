from __future__ import annotations

import json
import unittest
from pathlib import Path

from runtime.errors import ValidationError
from runtime.settings import WorkspacePaths
from runtime.validation import parse_bank_document

ROOT = Path(__file__).resolve().parents[2]
BANK_PATH = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1" / "bank.v1.json"


class WindowsPathContractTests(unittest.TestCase):
    def test_workspace_paths_preserve_non_ascii_root(self) -> None:
        paths = WorkspacePaths.from_project_root(Path("D:/资料/雅思练习"))
        self.assertEqual("雅思练习", paths.root.name)
        self.assertEqual(paths.root / "data" / "history" / "attempts.v1.jsonl", paths.history_file)

    def test_drive_unc_backslash_and_encoded_paths_are_never_bank_resources(self) -> None:
        raw = json.loads(BANK_PATH.read_text(encoding="utf-8"))
        for value in ("D:/audio.wav", r"folder\audio.wav", "//server/share.wav", "%2e%2e/x.wav"):
            with self.subTest(value=value):
                raw["exercises"][0]["media"][0]["relative_path"] = value
                with self.assertRaises(ValidationError):
                    parse_bank_document(raw, bank_path=BANK_PATH)


if __name__ == "__main__":
    unittest.main()
