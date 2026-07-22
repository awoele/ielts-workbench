from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from runtime.service import WorkbenchService
from runtime.settings import WorkspacePaths


ROOT = Path(__file__).resolve().parents[2]
WRAPPER = ROOT / "runtime.ps1"
FIXTURE = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1"


class RuntimeWrapperTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.text = WRAPPER.read_text(encoding="utf-8")

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.workspace = Path(self.temp.name) / "portable-workspace"
        shutil.copytree(FIXTURE, self.workspace / "data" / "fixtures" / FIXTURE.name)

    def run_wrapper(self, *arguments: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [
                "powershell.exe",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(WRAPPER),
                *arguments,
            ],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            env={**os.environ, "IELTS_WORKBENCH_ROOT": str(self.workspace)},
            timeout=30,
        )

    def test_python_selection_has_stable_codex_fallback(self) -> None:
        self.assertIn("IELTS_WORKBENCH_PYTHON", self.text)
        self.assertIn("codex-primary-runtime", self.text)
        self.assertIn("WindowsApps", self.text)
        self.assertIn("sys.version_info >= (3, 10)", self.text)

    def test_report_runs_without_explicit_python_path(self) -> None:
        result = self.run_wrapper("report", "-Json")
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertEqual("progress.v1", json.loads(result.stdout)["schema_version"])

    def test_attempts_preserve_utf8_learner_text(self) -> None:
        service = WorkbenchService.from_paths(WorkspacePaths.from_project_root(self.workspace))
        service.submit_attempt(
            {
                "schema_version": "attempt.v1",
                "client_submission_id": "6208f83b-7874-48fb-a7de-bae119f1f65d",
                "exercise_id": "synthetic.academic.reading.short.v1",
                "started_at": "2026-07-22T00:00:00Z",
                "duration_seconds": 10,
                "answers": {"q1": "April"},
                "learner_notes": "中文复盘：证据句",
            }
        )

        result = self.run_wrapper("attempts", "list", "-Json")
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertEqual("中文复盘：证据句", json.loads(result.stdout)[0]["learner_notes"])

    def test_sources_status_runs_without_explicit_python_path(self) -> None:
        result = self.run_wrapper("sources", "status", "-Json")
        self.assertEqual(0, result.returncode, result.stderr)
        payload = json.loads(result.stdout)
        self.assertEqual("source-status.v1", payload["schema_version"])
        self.assertEqual(1, len(payload["packs"]))
        self.assertEqual("synthetic", payload["packs"][0]["source_class"])


if __name__ == "__main__":
    unittest.main()
