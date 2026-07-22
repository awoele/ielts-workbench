from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


class LauncherContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.text = (ROOT / "start.ps1").read_text(encoding="utf-8")

    def test_python_selection_order_and_windows_alias_guard(self) -> None:
        self.assertIn("[string]$PythonExe", self.text)
        self.assertIn("IELTS_WORKBENCH_PYTHON", self.text)
        self.assertIn("codex-primary-runtime", self.text)
        self.assertIn("WindowsApps", self.text)
        self.assertLess(self.text.index("$PythonExe"), self.text.index("IELTS_WORKBENCH_PYTHON"))
        self.assertIn("sys.version_info >= (3, 10)", self.text)

    def test_build_is_lockfile_based_and_staleness_aware(self) -> None:
        self.assertIn("package-lock.json", self.text)
        self.assertIn("npm", self.text)
        self.assertIn("ci", self.text)
        self.assertIn("run", self.text)
        self.assertIn("build", self.text)
        self.assertIn("LastWriteTimeUtc", self.text)

    def test_launcher_runs_local_runtime_and_forwards_options(self) -> None:
        self.assertIn('"-m", "runtime", "serve"', self.text)
        self.assertIn("--port", self.text)
        self.assertIn("--no-browser", self.text)
        self.assertIn("Push-Location -LiteralPath $projectRoot", self.text)


if __name__ == "__main__":
    unittest.main()
