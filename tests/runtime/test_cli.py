from __future__ import annotations

import contextlib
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


if __name__ == "__main__":
    unittest.main()
