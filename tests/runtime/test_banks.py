from __future__ import annotations

import copy
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

from runtime.banks import BankRepository, ExerciseFilters
from runtime.errors import DuplicateExerciseError, NotFoundError
from runtime.settings import WorkspacePaths

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1"


class BankRepositoryTests(unittest.TestCase):
    def make_workspace(self) -> tuple[tempfile.TemporaryDirectory[str], WorkspacePaths]:
        temp = tempfile.TemporaryDirectory()
        root = Path(temp.name) / "中文项目"
        shutil.copytree(FIXTURE, root / "data" / "fixtures" / FIXTURE.name)
        paths = WorkspacePaths.from_project_root(root)
        return temp, paths

    def test_loads_from_explicit_root_independent_of_chinese_cwd(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        nested = paths.root / "更深" / "目录"
        nested.mkdir(parents=True)
        previous = Path.cwd()
        try:
            os.chdir(nested)
            repository = BankRepository.load(paths)
        finally:
            os.chdir(previous)
        self.assertEqual(4, len(repository.list()))

    def test_academic_filter_includes_shared_but_not_general_training(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        repository = BankRepository.load(paths)
        selected = repository.list(ExerciseFilters(exam_variant="academic"))
        self.assertEqual(4, len(selected))
        self.assertEqual({"academic", "shared"}, {item.exam_variant for item in selected})

    def test_loads_generated_bank_and_pack_lookup(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        raw = json.loads((FIXTURE / "bank.v1.json").read_text(encoding="utf-8"))
        raw["pack_id"] = "generated-demo"
        raw["private_only"] = True
        raw["exercises"] = [copy.deepcopy(raw["exercises"][2])]
        raw["exercises"][0]["exercise_id"] = "generated.writing.demo"
        raw["exercises"][0]["private_only"] = True
        destination = paths.generated_root / "generated-demo"
        destination.mkdir(parents=True)
        (destination / "bank.v1.json").write_text(json.dumps(raw), encoding="utf-8")
        repository = BankRepository.load(paths)
        exercise = repository.get("generated.writing.demo")
        self.assertEqual("generated-demo", repository.pack_for(exercise.exercise_id).pack_id)
        self.assertTrue(repository.pack_for(exercise.exercise_id).generated)

    def test_duplicate_exercise_across_packs_is_rejected(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        raw = json.loads((FIXTURE / "bank.v1.json").read_text(encoding="utf-8"))
        raw["pack_id"] = "duplicate-pack"
        destination = paths.generated_root / "duplicate-pack"
        destination.mkdir(parents=True)
        (destination / "bank.v1.json").write_text(json.dumps(raw), encoding="utf-8")
        with self.assertRaises(DuplicateExerciseError):
            BankRepository.load(paths)

    def test_unavailable_generated_asset_is_filtered_but_indexed(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        raw = json.loads((FIXTURE / "bank.v1.json").read_text(encoding="utf-8"))
        raw["pack_id"] = "official-missing"
        raw["private_only"] = True
        raw["exercises"] = [copy.deepcopy(raw["exercises"][0])]
        raw["exercises"][0]["exercise_id"] = "official.missing.listening"
        raw["exercises"][0]["private_only"] = True
        destination = paths.generated_root / "official-missing"
        destination.mkdir(parents=True)
        (destination / "bank.v1.json").write_text(json.dumps(raw), encoding="utf-8")
        repository = BankRepository.load(paths)
        self.assertNotIn("official.missing.listening", {x.exercise_id for x in repository.list()})
        all_ids = {
            x.exercise_id
            for x in repository.list(ExerciseFilters(available_only=False))
        }
        self.assertIn("official.missing.listening", all_ids)

    def test_missing_exercise_raises_stable_not_found(self) -> None:
        temp, paths = self.make_workspace()
        self.addCleanup(temp.cleanup)
        with self.assertRaises(NotFoundError):
            BankRepository.load(paths).get("no-such-exercise")


if __name__ == "__main__":
    unittest.main()
