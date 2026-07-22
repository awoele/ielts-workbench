from __future__ import annotations

import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


class PrivateMaterialGuardTests(unittest.TestCase):
    def test_private_download_and_generated_bank_paths_are_git_ignored(self) -> None:
        private_file = (
            "private-materials/official/ielts-org-academic-samples-2023-v1/"
            "audio/listening-task-1.mp3"
        )
        generated_file = (
            "data/generated/ielts-org-academic-samples-2023-v1/bank.v1.json"
        )
        for relative in (private_file, generated_file):
            with self.subTest(relative=relative):
                result = subprocess.run(
                    ["git", "check-ignore", "--quiet", relative],
                    cwd=ROOT,
                    check=False,
                )
                self.assertEqual(result.returncode, 0)

        source_catalog = (
            "data/source-catalogs/ielts-org-academic-samples-2023.v1.json"
        )
        result = subprocess.run(
            ["git", "check-ignore", "--quiet", source_catalog],
            cwd=ROOT,
            check=False,
        )
        self.assertEqual(result.returncode, 1)

    def test_catalog_relative_paths_cannot_escape_the_private_pack(self) -> None:
        from runtime.sources.catalog import CatalogError, parse_source_catalog

        base = {
            "schema_version": "source-catalog.v1",
            "catalog_id": "test-v1",
            "pack_id": "test-v1",
            "version": "1.0.0",
            "verified_at": "2026-07-22T00:00:00Z",
            "publisher": "Test",
            "landing_url": "https://ielts.org/test",
            "terms_url": "https://ielts.org/legal/test",
            "usage": {
                "personal_use_only": True,
                "non_commercial_only": True,
                "credit_required": True,
                "redistribution_allowed": False,
                "modification_allowed": False,
                "note": "Test.",
            },
            "assets": [
                {
                    "asset_id": "asset",
                    "url": "https://ielts.org/cdn/example.pdf",
                    "bytes": 5,
                    "sha256": "0" * 64,
                    "media_type": "application/pdf",
                    "role": "question_document",
                    "relative_path": "documents/example.pdf",
                }
            ],
        }
        for unsafe in (
            "../outside.pdf",
            "documents/../../outside.pdf",
            "C:/outside.pdf",
            "\\\\server\\share\\outside.pdf",
            "/absolute.pdf",
            "documents\\outside.pdf",
            "documents/%2e%2e/outside.pdf",
        ):
            with self.subTest(path=unsafe):
                base["assets"][0]["relative_path"] = unsafe
                with self.assertRaises(CatalogError):
                    parse_source_catalog(base)


if __name__ == "__main__":
    unittest.main()
