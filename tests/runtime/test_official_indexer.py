from __future__ import annotations

import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = (
    ROOT
    / "data"
    / "source-catalogs"
    / "ielts-org-academic-samples-2023.v1.json"
)


def verified_manifest(catalog):
    return {
        "schema_version": "pack-manifest.v1",
        "pack_id": catalog.pack_id,
        "catalog_id": catalog.catalog_id,
        "created_at": "2026-07-22T01:02:03Z",
        "generator": {"id": "test", "version": "1.0.0"},
        "usage": {
            "copyright_status": "official_sample",
            "private_only": True,
            "note": "Test manifest.",
        },
        "assets": [
            {
                "asset_id": asset.asset_id,
                "relative_path": asset.relative_path,
                "media_type": asset.media_type,
                "role": asset.role,
                "bytes": asset.bytes,
                "sha256": asset.sha256,
                "observed_bytes": asset.bytes,
                "observed_sha256": asset.sha256,
                "source_url": asset.url,
                "final_url": asset.url,
                "response_content_type": asset.media_type,
                "last_modified": None,
                "retrieved_at": "2026-07-22T01:02:03Z",
                "integrity_status": "verified",
                "sync_action": "downloaded",
            }
            for asset in catalog.assets
        ],
    }


class OfficialIndexerTests(unittest.TestCase):
    def test_static_index_builds_all_twenty_nine_source_backed_exercises(self) -> None:
        from runtime.sources.catalog import load_source_catalog
        from runtime.sources.official_samples import build_official_bank
        from runtime.validation import parse_bank_document

        catalog = load_source_catalog(CATALOG_PATH)
        manifest = verified_manifest(catalog)
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "bank.v1.json"
            first = build_official_bank(catalog, manifest, output)
            first_bytes = output.read_bytes()
            second = build_official_bank(catalog, manifest, output)

            self.assertEqual(first, second)
            self.assertEqual(first_bytes, output.read_bytes())
            document = parse_bank_document(first, bank_path=output)

        counts = Counter(exercise.skill for exercise in document.exercises)
        self.assertEqual(
            counts,
            {"listening": 8, "reading": 13, "writing": 5, "speaking": 3},
        )
        self.assertEqual(len(document.exercises), 29)
        self.assertEqual(
            len({exercise.exercise_id for exercise in document.exercises}), 29
        )
        for exercise in document.exercises:
            with self.subTest(exercise=exercise.exercise_id):
                self.assertTrue(exercise.private_only)
                self.assertEqual(exercise.copyright_status, "official_sample")
                self.assertEqual(exercise.difficulty, "unspecified")
                self.assertIn(exercise.marking_mode, {"self_review", "coach_review"})
                self.assertFalse(exercise.exact_key)
                self.assertTrue(exercise.source_refs)
                for ref in exercise.source_refs + exercise.media:
                    self.assertEqual(ref.relative_path, catalog.asset(ref.asset_id).relative_path)

        serialized = json.dumps(first, ensure_ascii=False)
        self.assertNotIn("https://", serialized)
        self.assertNotIn("accepted", serialized)

    def test_index_refuses_a_manifest_whose_observed_hash_drifted(self) -> None:
        from runtime.sources.catalog import load_source_catalog
        from runtime.sources.integrity import IntegrityError
        from runtime.sources.official_samples import build_official_bank

        catalog = load_source_catalog(CATALOG_PATH)
        manifest = verified_manifest(catalog)
        manifest["assets"][0]["observed_sha256"] = "0" * 64
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaises(IntegrityError):
                build_official_bank(
                    catalog, manifest, Path(temporary) / "bank.v1.json"
                )

    def test_page_ranges_are_conservative_and_bound_to_known_pdfs(self) -> None:
        from runtime.sources.catalog import load_source_catalog
        from runtime.sources.official_samples import build_official_bank

        page_counts = {
            "listening-tasks-pdf": 33,
            "academic-reading-tasks-pdf": 46,
            "academic-writing-tasks-pdf": 26,
            "speaking-tasks-pdf": 7,
        }
        catalog = load_source_catalog(CATALOG_PATH)
        with tempfile.TemporaryDirectory() as temporary:
            bank = build_official_bank(
                catalog,
                verified_manifest(catalog),
                Path(temporary) / "bank.v1.json",
            )

        for exercise in bank["exercises"]:
            for ref in exercise["source_refs"]:
                self.assertGreaterEqual(ref["page_start"], 1)
                self.assertGreaterEqual(ref["page_end"], ref["page_start"])
                self.assertLessEqual(ref["page_end"], page_counts[ref["asset_id"]])


if __name__ == "__main__":
    unittest.main()
