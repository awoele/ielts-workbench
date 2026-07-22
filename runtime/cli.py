"""Command-line entrypoint for the local IELTS Workbench."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Mapping, Sequence
from typing import Any

from .attempts import AttemptStore, attempt_record_to_dict
from .banks import BankRepository, ExerciseFilters
from .errors import WorkbenchError
from .reports import build_progress, progress_to_dict
from .settings import WorkspacePaths
from .validation import SKILLS


def _json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m runtime", description=__doc__)
    subcommands = parser.add_subparsers(dest="command", required=True)

    validate = subcommands.add_parser("validate", help="validate all local banks")
    validate.add_argument("--json", action="store_true", dest="as_json")

    report = subcommands.add_parser("report", help="rebuild the progress report")
    report.add_argument("--json", action="store_true", dest="as_json")

    attempts = subcommands.add_parser("attempts", help="read append-only attempt history")
    attempt_commands = attempts.add_subparsers(dest="attempt_command", required=True)
    attempt_list = attempt_commands.add_parser("list", help="list recent attempts")
    attempt_list.add_argument("--json", action="store_true", dest="as_json")
    attempt_list.add_argument("--limit", type=int, default=20)
    attempt_list.add_argument("--skill", choices=sorted(SKILLS))

    serve = subcommands.add_parser("serve", help="serve the private local application")
    serve.add_argument("--port", type=int, default=8765)
    serve.add_argument("--no-browser", action="store_true")

    sync = subcommands.add_parser("sync", help="synchronize an explicit private source pack")
    sync_commands = sync.add_subparsers(dest="sync_command", required=True)
    official = sync_commands.add_parser(
        "official-samples", help="synchronize the locked IELTS.org sample catalog"
    )
    official.add_argument("--refresh", action="store_true")
    return parser


def _validate(paths: WorkspacePaths, as_json: bool) -> int:
    repository = BankRepository.load(paths)
    exercises = repository.list(ExerciseFilters(available_only=False))
    result = {
        "schema_version": "validation.v1",
        "pack_count": len(repository.packs),
        "exercise_count": len(exercises),
        "skills": sorted({exercise.skill for exercise in exercises}),
        "valid": True,
    }
    print(_json(result) if as_json else f"Validated {len(repository.packs)} pack(s) and {len(exercises)} exercise(s).")
    return 0


def _report(paths: WorkspacePaths, as_json: bool) -> int:
    summary = build_progress(AttemptStore(paths.history_file).iter_valid())
    result = progress_to_dict(summary)
    if as_json:
        print(_json(result))
    else:
        print(f"Attempts: {summary.attempt_count}")
        for row in summary.by_skill:
            accuracy = "no objective evidence" if row.objective_accuracy is None else f"{row.objective_accuracy:.1%}"
            print(f"{row.skill}: {row.attempt_count} attempt(s), {accuracy}")
    return 0


def _attempts_list(paths: WorkspacePaths, limit: int, skill: str | None, as_json: bool) -> int:
    records = AttemptStore(paths.history_file).list(limit=limit, skill=skill)
    result = [attempt_record_to_dict(record) for record in records]
    if as_json:
        print(_json(result))
    else:
        for record in records:
            print(f"{record.submitted_at} {record.skill} {record.exercise_id} {record.attempt_id}")
    return 0


def _serve(paths: WorkspacePaths, port: int, no_browser: bool) -> int:
    from .http_server import serve

    return int(serve(paths=paths, port=port, open_browser=not no_browser) or 0)


def _sync_official(paths: WorkspacePaths, refresh: bool) -> int:
    try:
        from .sources.official_samples import sync_official_samples
    except ImportError as exc:
        raise WorkbenchError("official sample synchronizer is not installed") from exc
    result: Any = sync_official_samples(paths=paths, refresh=refresh)
    if isinstance(result, Mapping):
        print(_json(dict(result)))
    elif hasattr(result, "as_dict"):
        print(_json(result.as_dict()))
    else:
        print(str(result))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    paths = WorkspacePaths.default()
    try:
        if args.command == "validate":
            return _validate(paths, args.as_json)
        if args.command == "report":
            return _report(paths, args.as_json)
        if args.command == "attempts" and args.attempt_command == "list":
            return _attempts_list(paths, args.limit, args.skill, args.as_json)
        if args.command == "serve":
            return _serve(paths, args.port, args.no_browser)
        if args.command == "sync" and args.sync_command == "official-samples":
            return _sync_official(paths, args.refresh)
        raise WorkbenchError("unsupported command")
    except WorkbenchError as exc:
        print(_json(exc.as_dict()), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
