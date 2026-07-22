from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = (
    ROOT
    / "data"
    / "source-catalogs"
    / "ielts-org-academic-samples-2023.v1.json"
)


class OfficialCatalogTests(unittest.TestCase):
    def test_locked_catalog_contains_the_verified_eighteen_assets(self) -> None:
        from runtime.sources.catalog import load_source_catalog

        catalog = load_source_catalog(CATALOG_PATH)

        self.assertEqual(catalog.schema_version, "source-catalog.v1")
        self.assertEqual(catalog.catalog_id, "ielts-org-academic-samples-2023-v1")
        self.assertEqual(catalog.pack_id, catalog.catalog_id)
        self.assertEqual(len(catalog.assets), 18)
        self.assertEqual(sum(asset.bytes for asset in catalog.assets), 23_208_848)
        self.assertEqual(
            sum(asset.media_type == "application/pdf" for asset in catalog.assets), 7
        )
        self.assertEqual(
            sum(asset.media_type == "audio/mpeg" for asset in catalog.assets), 11
        )
        self.assertEqual(
            catalog.asset("listening-task-8-audio").sha256,
            "674b14b3346a84ea239e90b67c78a750431f387fc814d31f1fc600208a2f05f7",
        )
        self.assertEqual(
            catalog.asset("academic-reading-tasks-pdf").bytes,
            933_674,
        )
        self.assertTrue(catalog.usage.personal_use_only)
        self.assertTrue(catalog.usage.non_commercial_only)
        self.assertTrue(catalog.usage.credit_required)
        self.assertFalse(catalog.usage.redistribution_allowed)
        self.assertFalse(catalog.usage.modification_allowed)

    def test_asset_ids_urls_and_private_paths_are_all_unique(self) -> None:
        from runtime.sources.catalog import load_source_catalog

        catalog = load_source_catalog(CATALOG_PATH)
        for values in (
            [asset.asset_id for asset in catalog.assets],
            [asset.url for asset in catalog.assets],
            [asset.relative_path for asset in catalog.assets],
        ):
            self.assertEqual(len(values), len(set(values)))

    def test_catalog_parser_rejects_duplicate_identity_fields(self) -> None:
        from runtime.sources.catalog import CatalogError, parse_source_catalog

        raw = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        for field in ("asset_id", "url", "relative_path"):
            with self.subTest(field=field):
                candidate = copy.deepcopy(raw)
                candidate["assets"][1][field] = candidate["assets"][0][field]
                with self.assertRaisesRegex(CatalogError, "unique"):
                    parse_source_catalog(candidate)

    def test_only_exact_catalog_urls_are_downloadable(self) -> None:
        from runtime.sources.catalog import CatalogError, load_source_catalog

        catalog = load_source_catalog(CATALOG_PATH)
        allowed = catalog.allowed_urls
        catalog.validate_download_url(catalog.assets[0].url)

        rejected = (
            "http://ielts.org/cdn/example.pdf",
            "https://ielts.org:444/cdn/example.pdf",
            "https://user:pass@ielts.org/cdn/example.pdf",
            "https://ielts.org/example.pdf",
            "https://ielts.org/cdn/example.pdf?download=1",
            "https://ielts.org/cdn/example.pdf#page=1",
            "https://ielts.org/cdn/not-in-the-locked-catalog.pdf",
            "https://ielts.inspera.com/example",
            "https://s3.eu-west-2.amazonaws.com/ielts-web-static/example.mp3",
            "https://takeielts.britishcouncil.org/example.pdf",
            "https://ielts.idp.com/example.pdf",
        )
        for url in rejected:
            with self.subTest(url=url):
                with self.assertRaises(CatalogError):
                    catalog.validate_download_url(url)
                self.assertNotIn(url, allowed)


if __name__ == "__main__":
    unittest.main()
