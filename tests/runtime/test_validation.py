from __future__ import annotations

import copy
import hashlib
import json
import tempfile
import unittest
import wave
from pathlib import Path

from runtime.errors import ValidationError
from runtime.validation import parse_attempt_submission, parse_bank_document

ROOT = Path(__file__).resolve().parents[2]
BANK_PATH = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1" / "bank.v1.json"
AUDIO_PATH = BANK_PATH.parent / "media" / "listening-demo.wav"


class BankValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.raw = json.loads(BANK_PATH.read_text(encoding="utf-8"))

    def parse(self, raw=None):
        return parse_bank_document(self.raw if raw is None else raw, bank_path=BANK_PATH)

    def test_synthetic_bank_has_all_four_skills(self) -> None:
        bank = self.parse()
        self.assertEqual("bank.v1", bank.schema_version)
        self.assertEqual(
            {"listening", "reading", "writing", "speaking"},
            {exercise.skill for exercise in bank.exercises},
        )
        self.assertTrue(all(exercise.copyright_status == "synthetic" for exercise in bank.exercises))
        self.assertTrue(all(not exercise.private_only for exercise in bank.exercises))

    def test_schema_version_is_exact(self) -> None:
        self.raw["schema_version"] = "bank.v2"
        with self.assertRaisesRegex(ValidationError, "must equal 'bank.v1'"):
            self.parse()

    def test_exercise_ids_are_unique(self) -> None:
        self.raw["exercises"][1]["exercise_id"] = self.raw["exercises"][0]["exercise_id"]
        with self.assertRaisesRegex(ValidationError, "exercise_id values must be unique"):
            self.parse()

    def test_allowed_enums_are_enforced(self) -> None:
        cases = {
            "exam_variant": "not-academic",
            "skill": "grammar",
            "difficulty": "hard-ish",
        }
        for key, value in cases.items():
            with self.subTest(key=key):
                raw = copy.deepcopy(self.raw)
                raw["exercises"][0][key] = value
                with self.assertRaises(ValidationError):
                    self.parse(raw)
        raw = copy.deepcopy(self.raw)
        raw["exercises"][0]["response_schema"]["fields"][0]["kind"] = "upload"
        with self.assertRaises(ValidationError):
            self.parse(raw)
        raw = copy.deepcopy(self.raw)
        raw["exercises"][0]["marking"]["mode"] = "ai_guess"
        with self.assertRaises(ValidationError):
            self.parse(raw)

    def test_question_count_must_be_positive(self) -> None:
        self.raw["exercises"][0]["question_count"] = 0
        with self.assertRaisesRegex(ValidationError, ">= 1"):
            self.parse()

    def test_resource_paths_are_normalized_posix_relative_paths(self) -> None:
        invalid = (
            "../secret.mp3",
            "media\\clip.mp3",
            "C:/secret.mp3",
            "//server/share.mp3",
            "/absolute/clip.mp3",
            "%2e%2e/secret.mp3",
            "media//clip.mp3",
            "https://example.test/clip.mp3",
        )
        for relative_path in invalid:
            with self.subTest(path=relative_path):
                raw = copy.deepcopy(self.raw)
                raw["exercises"][0]["media"][0]["relative_path"] = relative_path
                with self.assertRaises(ValidationError):
                    self.parse(raw)

    def test_exact_key_fields_must_match_response_fields(self) -> None:
        del self.raw["exercises"][0]["marking"]["exact_key"]["q4"]
        with self.assertRaisesRegex(ValidationError, "exactly match"):
            self.parse()

    def test_exact_key_is_immutable(self) -> None:
        exercise = self.parse().exercises[0]
        with self.assertRaises(TypeError):
            exercise.exact_key["q1"] = exercise.exact_key["q1"]  # type: ignore[index]

    def test_audio_fixture_is_deterministic_pcm(self) -> None:
        payload = AUDIO_PATH.read_bytes()
        self.assertEqual(
            "0d18007c1dd489616bcf8c8f6a6df36c6d14a5a5a4d1876c73edbf275dff3e1f",
            hashlib.sha256(payload).hexdigest(),
        )
        with wave.open(str(AUDIO_PATH), "rb") as wav_file:
            self.assertEqual((1, 2, 16000), (wav_file.getnchannels(), wav_file.getsampwidth(), wav_file.getframerate()))


class AttemptSubmissionValidationTests(unittest.TestCase):
    def valid(self) -> dict[str, object]:
        return {
            "schema_version": "attempt.v1",
            "client_submission_id": "2c3f3401-af24-4b56-9102-5abf8ccf26df",
            "exercise_id": "synthetic.academic.reading.short.v1",
            "started_at": "2026-07-22T08:00:00+08:00",
            "duration_seconds": 10,
            "answers": {"q1": "April", "q2": ["A", "C"]},
            "learner_notes": "中文笔记",
        }

    def test_parses_strings_and_string_arrays(self) -> None:
        result = parse_attempt_submission(self.valid())
        self.assertEqual("April", result.answers["q1"])
        self.assertEqual(("A", "C"), result.answers["q2"])
        self.assertEqual("中文笔记", result.learner_notes)

    def test_rejects_non_uuid_and_naive_timestamp(self) -> None:
        raw = self.valid()
        raw["client_submission_id"] = "same-request"
        with self.assertRaisesRegex(ValidationError, "must be a UUID"):
            parse_attempt_submission(raw)
        raw = self.valid()
        raw["started_at"] = "2026-07-22T08:00:00"
        with self.assertRaisesRegex(ValidationError, "timezone"):
            parse_attempt_submission(raw)


if __name__ == "__main__":
    unittest.main()
