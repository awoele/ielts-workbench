from __future__ import annotations

import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

from runtime.attempts import AttemptStore
from runtime.marking import score_attempt
from runtime.validation import parse_attempt_submission, parse_bank_document

ROOT = Path(__file__).resolve().parents[2]
BANK_PATH = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1" / "bank.v1.json"


class AttemptStoreTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        bank = parse_bank_document(
            json.loads(BANK_PATH.read_text(encoding="utf-8")), bank_path=BANK_PATH
        )
        cls.reading = next(item for item in bank.exercises if item.skill == "reading")
        cls.writing = next(item for item in bank.exercises if item.skill == "writing")

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "history" / "attempts.v1.jsonl"
        self.store = AttemptStore(self.path)

    def submission(self, *, client_id: str | None = None, exercise=None, notes="中文复盘"):
        exercise = exercise or self.reading
        return parse_attempt_submission(
            {
                "schema_version": "attempt.v1",
                "client_submission_id": client_id or str(uuid4()),
                "exercise_id": exercise.exercise_id,
                "started_at": "2026-07-22T08:00:00+08:00",
                "duration_seconds": 123,
                "answers": {"q1": "April"} if exercise.skill == "reading" else {"essay": "My essay"},
                "learner_notes": notes,
            }
        )

    def append(self, submission, exercise=None):
        exercise = exercise or self.reading
        return self.store.append(submission, exercise, score_attempt(exercise, submission.answers))

    def test_server_generates_ids_timestamps_and_preserves_utf8_notes(self) -> None:
        result = self.append(self.submission())
        self.assertFalse(result.replayed)
        self.assertNotEqual(result.record.attempt_id, result.record.client_submission_id)
        self.assertTrue(result.record.submitted_at.endswith("Z"))
        self.assertEqual("中文复盘", result.record.learner_notes)
        self.assertIn("中文复盘", self.path.read_text(encoding="utf-8"))

    def test_idempotent_replay_returns_original_without_append(self) -> None:
        client_id = str(uuid4())
        first = self.append(self.submission(client_id=client_id))
        first_bytes = self.path.read_bytes()
        replay = self.append(self.submission(client_id=client_id, notes="different"))
        self.assertTrue(replay.replayed)
        self.assertEqual(first.record.attempt_id, replay.record.attempt_id)
        self.assertEqual(first_bytes, self.path.read_bytes())

    def test_second_append_preserves_exact_byte_prefix(self) -> None:
        self.append(self.submission())
        prefix = self.path.read_bytes()
        self.append(self.submission())
        self.assertTrue(self.path.read_bytes().startswith(prefix))

    def test_concurrent_submissions_are_complete_and_unique(self) -> None:
        submissions = [self.submission() for _ in range(24)]
        with ThreadPoolExecutor(max_workers=8) as executor:
            results = list(executor.map(self.append, submissions))
        self.assertEqual(24, len(self.store.list(limit=100)))
        self.assertEqual(24, len({result.record.attempt_id for result in results}))
        self.assertEqual(24, len(self.path.read_bytes().splitlines()))

    def test_concurrent_same_uuid_appends_once(self) -> None:
        submission = self.submission(client_id=str(uuid4()))
        with ThreadPoolExecutor(max_workers=8) as executor:
            results = list(executor.map(lambda _: self.append(submission), range(16)))
        self.assertEqual(1, len(self.store.list()))
        self.assertEqual(1, len({result.record.attempt_id for result in results}))

    def test_lookup_filter_limit_and_newest_first(self) -> None:
        first = self.append(self.submission()).record
        writing_submission = self.submission(exercise=self.writing)
        second = self.append(writing_submission, self.writing).record
        self.assertEqual(first.attempt_id, self.store.get(first.attempt_id).attempt_id)
        self.assertEqual((second.attempt_id,), tuple(x.attempt_id for x in self.store.list(limit=1)))
        self.assertEqual((first.attempt_id,), tuple(x.attempt_id for x in self.store.list(skill="reading")))

    def test_corrupt_lines_are_reported_skipped_and_never_rewritten(self) -> None:
        first = self.append(self.submission()).record
        with self.path.open("ab") as output:
            output.write(b"{definitely-not-json}\n")
        corrupted_prefix = self.path.read_bytes()
        self.assertEqual((first.attempt_id,), tuple(x.attempt_id for x in self.store.iter_valid()))
        self.assertEqual(1, len(self.store.last_read_issues))
        self.append(self.submission())
        self.assertTrue(self.path.read_bytes().startswith(corrupted_prefix))
        self.assertEqual(2, len(self.store.list()))


if __name__ == "__main__":
    unittest.main()
