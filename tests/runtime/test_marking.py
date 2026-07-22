from __future__ import annotations

import json
import unittest
from dataclasses import replace
from pathlib import Path
from types import MappingProxyType

from runtime.marking import score_attempt
from runtime.models import ExactAnswer, ResponseField
from runtime.validation import parse_bank_document

ROOT = Path(__file__).resolve().parents[2]
BANK_PATH = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1" / "bank.v1.json"


class DeterministicMarkingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        bank = parse_bank_document(
            json.loads(BANK_PATH.read_text(encoding="utf-8")), bank_path=BANK_PATH
        )
        cls.reading = next(item for item in bank.exercises if item.skill == "reading")
        cls.writing = next(item for item in bank.exercises if item.skill == "writing")

    def test_trim_whitespace_collapse_and_casefold_are_explicit(self) -> None:
        score = score_attempt(
            self.reading,
            {
                "q1": "  APRIL   2024 ",
                "q2": "  six\tweekends ",
                "q3": "MEETING   NEIGHBOURS",
                "q4": "rainwater tanks",
            },
        )
        self.assertIsNotNone(score)
        assert score is not None
        self.assertEqual((4, 4, 1.0), (score.answered_items, score.correct_items, score.accuracy))

    def test_case_sensitive_key_is_respected(self) -> None:
        exact = dict(self.reading.exact_key)
        exact["q1"] = ExactAnswer(("April",), case_sensitive=True)
        exercise = replace(self.reading, exact_key=MappingProxyType(exact))
        score = score_attempt(exercise, {"q1": "APRIL"})
        assert score is not None
        self.assertFalse(score.item_results["q1"])

    def test_missing_and_incorrect_answers_are_false_without_fuzzy_matching(self) -> None:
        score = score_attempt(self.reading, {"q1": "Aprill"})
        assert score is not None
        self.assertEqual(0, score.correct_items)
        self.assertEqual(
            {"q1": False, "q2": False, "q3": False, "q4": False},
            dict(score.item_results),
        )

    def test_multi_choice_uses_set_comparison(self) -> None:
        field = ResponseField("choices", "Choices", "multi_choice", True, ("A", "B", "C"))
        exercise = replace(
            self.reading,
            response_fields=(field,),
            question_count=1,
            exact_key=MappingProxyType({"choices": ExactAnswer(("A", "C"), False)}),
        )
        score = score_attempt(exercise, {"choices": [" c ", "a"]})
        assert score is not None
        self.assertEqual(1, score.correct_items)
        score = score_attempt(exercise, {"choices": ["A", "B", "C"]})
        assert score is not None
        self.assertEqual(0, score.correct_items)

    def test_coach_review_or_missing_key_is_unscored(self) -> None:
        self.assertIsNone(score_attempt(self.writing, {"essay": "Text"}))
        self.assertIsNone(
            score_attempt(replace(self.reading, exact_key=MappingProxyType({})), {"q1": "April"})
        )


if __name__ == "__main__":
    unittest.main()
