from __future__ import annotations

import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL_ROOT = ROOT / ".agents" / "skills" / "ielts-workbench"


class SkillStructureTests(unittest.TestCase):
    def test_frontmatter_has_only_name_and_description(self) -> None:
        text = (SKILL_ROOT / "SKILL.md").read_text(encoding="utf-8")
        match = re.match(r"\A---\n(.*?)\n---\n", text, flags=re.DOTALL)
        self.assertIsNotNone(match)
        keys = [line.split(":", 1)[0] for line in match.group(1).splitlines()]
        self.assertEqual(keys, ["name", "description"])
        self.assertIn("name: ielts-workbench", match.group(0))
        self.assertNotIn("TODO", text)

    def test_skill_is_compact_and_all_references_exist(self) -> None:
        text = (SKILL_ROOT / "SKILL.md").read_text(encoding="utf-8")
        self.assertLess(len(text.splitlines()), 500)
        references = set(re.findall(r"references/([a-z-]+\.md)", text))
        expected = {
            "academic-format.md",
            "task-types.md",
            "writing.md",
            "speaking.md",
            "reading.md",
            "listening.md",
            "vocabulary.md",
            "study-loop.md",
            "progress-contract.md",
            "content-boundaries.md",
        }
        self.assertEqual(references, expected)
        for name in expected:
            self.assertTrue((SKILL_ROOT / "references" / name).is_file(), name)

    def test_openai_yaml_is_local_and_invocable(self) -> None:
        text = (SKILL_ROOT / "agents" / "openai.yaml").read_text(encoding="utf-8")
        self.assertIn('display_name: "IELTS Workbench"', text)
        self.assertIn("$ielts-workbench", text)
        self.assertNotIn("dependencies:", text)
        self.assertNotIn("url:", text)


if __name__ == "__main__":
    unittest.main()

