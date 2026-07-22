from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL_ROOT = ROOT / ".agents" / "skills" / "ielts-workbench"


class SkillReferenceTests(unittest.TestCase):
    def read(self, name: str) -> str:
        return (SKILL_ROOT / "references" / name).read_text(encoding="utf-8")

    def test_core_defaults_and_runtime_contract(self) -> None:
        skill = (SKILL_ROOT / "SKILL.md").read_text(encoding="utf-8")
        self.assertIn("IELTS Academic", skill)
        self.assertIn("简体中文", skill)
        self.assertIn("python -m runtime report --json", skill)
        self.assertIn("python -m runtime attempts list", skill)
        self.assertIn("练习反馈", skill)

    def test_evidence_boundaries_are_explicit(self) -> None:
        self.assertIn("provisional", self.read("writing.md"))
        self.assertIn("pronunciation", self.read("speaking.md"))
        self.assertIn("不得编造", self.read("reading.md"))
        self.assertIn("本地 app", self.read("listening.md"))
        self.assertIn("synthetic", self.read("content-boundaries.md"))

    def test_task_type_slugs_match_bank_contract(self) -> None:
        text = self.read("task-types.md")
        for slug in (
            "form_completion",
            "multiple_choice",
            "matching_headings",
            "true_false_not_given",
            "academic_task_1",
            "essay_task_2",
            "speaking_part_2",
        ):
            self.assertIn(f"`{slug}`", text)


if __name__ == "__main__":
    unittest.main()

