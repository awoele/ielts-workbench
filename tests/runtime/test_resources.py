from __future__ import annotations

import json
import os
import shutil
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from types import MappingProxyType

from runtime.banks import BankRepository
from runtime.errors import ResourceUnavailableError, UnsafePathError
from runtime.models import AnswerRef, LoadedPack
from runtime.resources import resolve_exercise_resource
from runtime.settings import WorkspacePaths

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "data" / "fixtures" / "synthetic-four-skill-v1"


class ResourceResolutionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name) / "workspace"
        shutil.copytree(FIXTURE, root / "data" / "fixtures" / FIXTURE.name)
        self.paths = WorkspacePaths.from_project_root(root)
        self.repository = BankRepository.load(self.paths)
        self.exercise = self.repository.get("synthetic.academic.listening.part1.v1")
        self.pack = self.repository.pack_for(self.exercise.exercise_id)

    def test_resolves_exact_manifest_resource(self) -> None:
        resource = resolve_exercise_resource(
            self.paths, self.pack, self.exercise, "listening-audio"
        )
        self.assertEqual("audio/wav", resource.media_type)
        self.assertEqual("listening-demo.wav", resource.filename)
        self.assertEqual(313644, resource.size)

    def changed_manifest(self, **changes) -> LoadedPack:
        manifest = json.loads((self.pack.resource_root / "pack.manifest.json").read_text(encoding="utf-8"))
        manifest["assets"][0].update(changes)
        return replace(self.pack, manifest=MappingProxyType(manifest))

    def test_rejects_manifest_path_media_type_and_size_mismatch(self) -> None:
        cases = (
            {"relative_path": "media/other.wav"},
            {"media_type": "audio/mpeg"},
            {"bytes": 1},
        )
        for changes in cases:
            with self.subTest(changes=changes):
                with self.assertRaises(ResourceUnavailableError):
                    resolve_exercise_resource(
                        self.paths,
                        self.changed_manifest(**changes),
                        self.exercise,
                        "listening-audio",
                    )

    def test_asset_must_be_referenced_by_exercise(self) -> None:
        with self.assertRaises(ResourceUnavailableError):
            resolve_exercise_resource(self.paths, self.pack, self.exercise, "unlisted")

    def test_same_size_asset_tampering_is_rejected(self) -> None:
        audio = self.pack.resource_root / "media" / "listening-demo.wav"
        tampered = bytearray(audio.read_bytes())
        tampered[-1] ^= 1
        audio.write_bytes(tampered)
        self.assertEqual(313644, audio.stat().st_size)

        with self.assertRaises(ResourceUnavailableError):
            resolve_exercise_resource(
                self.paths, self.pack, self.exercise, "listening-audio"
            )

    def test_answer_reference_requires_explicit_post_submission_flag(self) -> None:
        answer_file = self.pack.resource_root / "media" / "answers.txt"
        answer_file.write_text("synthetic answer note", encoding="utf-8")
        answer = AnswerRef("answer-note", "media/answers.txt", "text/plain", "answer")
        exercise = replace(self.exercise, answer_refs=(answer,))
        manifest = json.loads((self.pack.resource_root / "pack.manifest.json").read_text(encoding="utf-8"))
        manifest["assets"].append(
            {
                "asset_id": "answer-note",
                "relative_path": "media/answers.txt",
                "media_type": "text/plain",
                "bytes": answer_file.stat().st_size,
            }
        )
        pack = replace(self.pack, manifest=MappingProxyType(manifest))
        with self.assertRaises(ResourceUnavailableError):
            resolve_exercise_resource(self.paths, pack, exercise, "answer-note")
        resolved = resolve_exercise_resource(
            self.paths, pack, exercise, "answer-note", include_answer_refs=True
        )
        self.assertEqual(answer_file.resolve(), resolved.path)

    def test_symlink_escape_is_rejected_when_supported(self) -> None:
        outside = Path(self.temp.name) / "outside.wav"
        outside.write_bytes(b"RIFF-outside")
        link = self.pack.resource_root / "media" / "escape.wav"
        try:
            link.symlink_to(outside)
        except (OSError, NotImplementedError):
            self.skipTest("symlink creation is not available")
        exercise = replace(
            self.exercise,
            media=(replace(self.exercise.media[0], relative_path="media/escape.wav"),),
        )
        pack = self.changed_manifest(relative_path="media/escape.wav", bytes=outside.stat().st_size)
        with self.assertRaises(UnsafePathError):
            resolve_exercise_resource(self.paths, pack, exercise, "listening-audio")


if __name__ == "__main__":
    unittest.main()
