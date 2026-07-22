from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from runtime.cli import main
from runtime.service import WorkbenchService
from runtime.settings import WorkspacePaths

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1"


class CliContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "中文工作区"
        shutil.copytree(FIXTURE, self.root / "data" / "fixtures" / FIXTURE.name)
        self.environment = patch.dict(os.environ, {"IELTS_WORKBENCH_ROOT": str(self.root)})
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def run_cli(self, *args: str) -> tuple[int, str, str]:
        stdout = io.StringIO()
        stderr = io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = main(args)
        return code, stdout.getvalue().strip(), stderr.getvalue().strip()

    def test_validate_json_contract(self) -> None:
        code, output, error = self.run_cli("validate", "--json")
        self.assertEqual((0, ""), (code, error))
        payload = json.loads(output)
        self.assertEqual((1, 4, True), (payload["pack_count"], payload["exercise_count"], payload["valid"]))

    def test_sources_status_json_contract(self) -> None:
        code, output, error = self.run_cli("sources", "status", "--json")
        self.assertEqual((0, ""), (code, error))
        payload = json.loads(output)
        self.assertEqual("source-status.v1", payload["schema_version"])
        self.assertEqual(1, len(payload["packs"]))
        pack = payload["packs"][0]
        self.assertEqual("synthetic-four-skill-v1", pack["source_pack_id"])
        self.assertEqual("synthetic", pack["source_class"])
        self.assertEqual("synthetic", pack["declared_source_class"])
        self.assertEqual("not_applicable", pack["integrity_status"])
        self.assertIsNone(pack["integrity_issue"])
        self.assertEqual(["listening", "reading", "speaking", "writing"], pack["skills"])
        self.assertEqual(4, pack["exercise_count"])
        self.assertEqual(4, pack["available_exercise_count"])
        self.assertTrue(pack["available"])
        self.assertFalse(pack["private_only"])
        self.assertEqual("2026-07-22T00:00:00Z", pack["verified_at"])

    def test_sources_status_skills_only_include_available_exercises(self) -> None:
        audio = (
            self.root
            / "data"
            / "fixtures"
            / "synthetic-four-skill-v1"
            / "media"
            / "listening-demo.wav"
        )
        audio.unlink()

        code, output, error = self.run_cli("sources", "status", "--json")
        self.assertEqual((0, ""), (code, error))
        pack = json.loads(output)["packs"][0]
        self.assertTrue(pack["available"])
        self.assertEqual(3, pack["available_exercise_count"])
        self.assertNotIn("listening", pack["skills"])

    def test_sources_status_rejects_same_size_official_asset_tampering(self) -> None:
        from runtime.sources.catalog import catalog_fingerprint, parse_source_catalog

        body = b"%PDF-1.7\nlocked sample body\n%%EOF\n"
        digest = hashlib.sha256(body).hexdigest()
        catalog = parse_source_catalog(
            {
                "schema_version": "source-catalog.v1",
                "catalog_id": "official-test-catalog-v1",
                "pack_id": "official-test-pack-v1",
                "version": "1.0.0",
                "verified_at": "2026-07-22T00:00:00Z",
                "publisher": "Test Publisher",
                "landing_url": "https://ielts.org/test",
                "terms_url": "https://ielts.org/legal/test",
                "usage": {
                    "personal_use_only": True,
                    "non_commercial_only": True,
                    "credit_required": True,
                    "redistribution_allowed": False,
                    "modification_allowed": False,
                    "note": "Test-only catalog.",
                },
                "assets": [
                    {
                        "asset_id": "question-pdf",
                        "url": "https://ielts.org/cdn/example.pdf",
                        "bytes": len(body),
                        "sha256": digest,
                        "media_type": "application/pdf",
                        "role": "question_document",
                        "relative_path": "documents/example.pdf",
                    }
                ],
            }
        )
        fingerprint = catalog_fingerprint(catalog)
        pack_root = self.root / "private-materials" / "official" / catalog.pack_id
        asset_path = pack_root / "documents" / "example.pdf"
        asset_path.parent.mkdir(parents=True)
        asset_path.write_bytes(body)
        manifest = {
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
                    "asset_id": "question-pdf",
                    "relative_path": "documents/example.pdf",
                    "media_type": "application/pdf",
                    "role": "question_document",
                    "bytes": len(body),
                    "sha256": digest,
                    "observed_bytes": len(body),
                    "observed_sha256": digest,
                    "source_url": "https://ielts.org/cdn/example.pdf",
                    "final_url": "https://ielts.org/cdn/example.pdf",
                    "response_content_type": "application/pdf",
                    "last_modified": None,
                    "retrieved_at": "2026-07-22T01:02:03Z",
                    "integrity_status": "verified",
                    "sync_action": "downloaded",
                }
            ],
        }
        (pack_root / "pack.manifest.json").write_text(
            json.dumps(manifest), encoding="utf-8"
        )

        source_bank = json.loads((FIXTURE / "bank.v1.json").read_text(encoding="utf-8"))
        exercise = next(
            item for item in source_bank["exercises"] if item["skill"] == "reading"
        )
        exercise["exercise_id"] = "official.test.reading.v1"
        exercise["copyright_status"] = "official_sample"
        exercise["private_only"] = True
        exercise["source_refs"] = [
            {
                "asset_id": "question-pdf",
                "relative_path": "documents/example.pdf",
                "media_type": "application/pdf",
                "role": "question_document",
                "page_start": 1,
                "page_end": 1,
            }
        ]
        exercise["media"] = []
        exercise["marking"] = {"mode": "self_review", "answer_refs": []}
        bank = {
            "schema_version": "bank.v1",
            "pack_id": catalog.pack_id,
            "generated_at": catalog.verified_at,
            "parser": {
                "id": "test",
                "version": "1.0.0",
                "catalog_fingerprint": fingerprint,
            },
            "private_only": True,
            "provenance": {
                "publisher": catalog.publisher,
                "catalog_id": catalog.catalog_id,
                "catalog_fingerprint": fingerprint,
                "manifest_relative_path": "pack.manifest.json",
                "asset_sha256": {"question-pdf": digest},
            },
            "exercises": [exercise],
        }
        generated = self.root / "data" / "generated" / catalog.pack_id
        generated.mkdir(parents=True)
        (generated / "bank.v1.json").write_text(json.dumps(bank), encoding="utf-8")

        with patch(
            "runtime.sources.official_samples.load_official_catalog",
            return_value=catalog,
        ):
            code, output, error = self.run_cli("sources", "status", "--json")
            self.assertEqual((0, ""), (code, error))
            verified = next(
                pack
                for pack in json.loads(output)["packs"]
                if pack["source_pack_id"] == catalog.pack_id
            )
            self.assertEqual("official_sample", verified["source_class"])
            self.assertEqual("verified", verified["integrity_status"])
            self.assertTrue(verified["available"])

            tampered = bytearray(body)
            tampered[12] ^= 1
            asset_path.write_bytes(tampered)
            self.assertEqual(len(body), asset_path.stat().st_size)

            code, output, error = self.run_cli("sources", "status", "--json")
            self.assertEqual((0, ""), (code, error))
            rejected = next(
                pack
                for pack in json.loads(output)["packs"]
                if pack["source_pack_id"] == catalog.pack_id
            )
            self.assertEqual("official_sample", rejected["declared_source_class"])
            self.assertEqual("invalid", rejected["source_class"])
            self.assertEqual("failed", rejected["integrity_status"])
            self.assertIn("SHA-256 changed", rejected["integrity_issue"])
            self.assertFalse(rejected["available"])
            self.assertEqual([], rejected["skills"])
            self.assertEqual(0, rejected["available_exercise_count"])

    def test_empty_report_json_contract(self) -> None:
        code, output, error = self.run_cli("report", "--json")
        self.assertEqual((0, ""), (code, error))
        payload = json.loads(output)
        self.assertEqual("progress.v1", payload["schema_version"])
        self.assertEqual(0, payload["attempt_count"])
        self.assertEqual(4, len(payload["by_skill"]))

    def test_attempts_list_json_limit_and_skill(self) -> None:
        service = WorkbenchService.from_paths(WorkspacePaths.from_project_root(self.root))
        service.submit_attempt(
            {
                "schema_version": "attempt.v1",
                "client_submission_id": "f1b7aa2b-4f1d-4400-8361-3bad5ea5e485",
                "exercise_id": "synthetic.academic.reading.short.v1",
                "started_at": "2026-07-22T00:00:00Z",
                "duration_seconds": 10,
                "answers": {"q1": "April"},
                "learner_notes": "",
            }
        )
        code, output, error = self.run_cli(
            "attempts", "list", "--json", "--limit", "20", "--skill", "reading"
        )
        self.assertEqual((0, ""), (code, error))
        attempts = json.loads(output)
        self.assertEqual(1, len(attempts))
        self.assertEqual("reading", attempts[0]["skill"])

    def test_service_public_exercise_never_serializes_answer_or_local_path(self) -> None:
        service = WorkbenchService.from_paths(WorkspacePaths.from_project_root(self.root))
        exercise = service.get_exercise("synthetic.academic.listening.part1.v1")
        serialized = json.dumps(exercise, ensure_ascii=False).casefold()
        self.assertNotIn("exact_key", serialized)
        self.assertNotIn("accepted", serialized)
        self.assertNotIn("relative_path", serialized)
        self.assertNotIn(str(self.root).casefold(), serialized)
        self.assertIn('"url"', serialized)

    def test_commands_ignore_nested_current_directory(self) -> None:
        nested = self.root / "app" / "嵌套"
        nested.mkdir(parents=True)
        previous = Path.cwd()
        try:
            os.chdir(nested)
            code, output, error = self.run_cli("report", "--json")
        finally:
            os.chdir(previous)
        self.assertEqual((0, ""), (code, error))
        self.assertEqual("progress.v1", json.loads(output)["schema_version"])

    def test_corrupt_history_is_reported_without_destroying_valid_output(self) -> None:
        history = self.root / "data" / "history" / "attempts.v1.jsonl"
        history.parent.mkdir(parents=True, exist_ok=True)
        history.write_text('{"broken":\n', encoding="utf-8")

        for arguments in (("report", "--json"), ("attempts", "list", "--json")):
            with self.subTest(arguments=arguments):
                code, output, error = self.run_cli(*arguments)
                self.assertEqual(0, code)
                json.loads(output)
                warning = json.loads(error)["warning"]
                self.assertEqual("history_records_skipped", warning["code"])
                self.assertEqual(1, warning["skipped_records"])
                self.assertEqual(1, warning["issues"][0]["line_number"])


if __name__ == "__main__":
    unittest.main()
