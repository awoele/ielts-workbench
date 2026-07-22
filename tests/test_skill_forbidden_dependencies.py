from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL_ROOT = ROOT / ".agents" / "skills" / "ielts-workbench"


class SkillForbiddenDependencyTests(unittest.TestCase):
    def test_skill_tree_has_no_claude_cloud_or_macos_runtime_dependency(self) -> None:
        combined = "\n".join(
            path.read_text(encoding="utf-8")
            for path in sorted(SKILL_ROOT.rglob("*"))
            if path.is_file()
        ).lower()
        forbidden = (
            "${claude_plugin_root}",
            "$arguments",
            "claude plugin",
            "/start-prep",
            "/daily-drill",
            "/mock-exam",
            "/session-report",
            "exam_coach_home",
            "ielts_buddy_home",
            "ieltsbuddy.igocn.cn",
            "streamable http",
            "oauth",
            "command -v say",
            "afplay",
        )
        for token in forbidden:
            with self.subTest(token=token):
                self.assertNotIn(token, combined)


if __name__ == "__main__":
    unittest.main()

