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
from .models import LoadedPack
from .reports import build_progress, progress_to_dict
from .settings import WorkspacePaths
from .validation import SKILLS


def _json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _emit_history_warning(store: AttemptStore) -> None:
    issues = store.last_read_issues
    if not issues:
        return
    print(
        _json(
            {
                "warning": {
                    "code": "history_records_skipped",
                    "message": "One or more invalid history lines were skipped; results are incomplete.",
                    "skipped_records": len(issues),
                    "issues": [
                        {"line_number": issue.line_number, "message": issue.message}
                        for issue in issues
                    ],
                }
            }
        ),
        file=sys.stderr,
    )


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

    sources = subcommands.add_parser("sources", help="inspect local source-pack availability")
    source_commands = sources.add_subparsers(dest="source_command", required=True)
    source_status = source_commands.add_parser(
        "status", help="report provenance and availability without changing local files"
    )
    source_status.add_argument("--json", action="store_true", dest="as_json")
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
    store = AttemptStore(paths.history_file)
    summary = build_progress(store.iter_valid())
    result = progress_to_dict(summary)
    if as_json:
        print(_json(result))
    else:
        print(f"Attempts: {summary.attempt_count}")
        for row in summary.by_skill:
            accuracy = "no objective evidence" if row.objective_accuracy is None else f"{row.objective_accuracy:.1%}"
            print(f"{row.skill}: {row.attempt_count} attempt(s), {accuracy}")
    _emit_history_warning(store)
    return 0


def _attempts_list(paths: WorkspacePaths, limit: int, skill: str | None, as_json: bool) -> int:
    store = AttemptStore(paths.history_file)
    records = store.list(limit=limit, skill=skill)
    result = [attempt_record_to_dict(record) for record in records]
    if as_json:
        print(_json(result))
    else:
        for record in records:
            print(f"{record.submitted_at} {record.skill} {record.exercise_id} {record.attempt_id}")
    _emit_history_warning(store)
    return 0


def _verify_locked_official_pack(
    paths: WorkspacePaths, pack: LoadedPack
) -> tuple[str, str | None]:
    from .sources.catalog import CatalogError, catalog_fingerprint
    from .sources.integrity import (
        IntegrityError,
        safe_pack_path,
        validate_manifest_against_catalog,
        verify_file,
    )
    from .sources.official_samples import load_official_catalog

    try:
        catalog = load_official_catalog(paths.root)
        if catalog.pack_id != pack.pack_id:
            raise IntegrityError("official pack is not covered by the locked local catalog")
        if not pack.document.private_only:
            raise IntegrityError("official pack must be private_only")

        fingerprint = catalog_fingerprint(catalog)
        if pack.document.generated_at != catalog.verified_at:
            raise IntegrityError("official bank generated_at does not match the locked catalog")
        if pack.document.parser.get("catalog_fingerprint") != fingerprint:
            raise IntegrityError("official bank parser fingerprint does not match the locked catalog")
        provenance = pack.document.provenance
        if provenance.get("catalog_id") != catalog.catalog_id:
            raise IntegrityError("official bank catalog_id does not match the locked catalog")
        if provenance.get("catalog_fingerprint") != fingerprint:
            raise IntegrityError("official bank provenance fingerprint does not match the locked catalog")
        asset_sha256 = provenance.get("asset_sha256")
        expected_hashes = {asset.asset_id: asset.sha256 for asset in catalog.assets}
        if not isinstance(asset_sha256, Mapping) or dict(asset_sha256) != expected_hashes:
            raise IntegrityError("official bank asset hashes do not match the locked catalog")

        validate_manifest_against_catalog(catalog, pack.manifest)
        usage = pack.manifest.get("usage")
        if (
            not isinstance(usage, Mapping)
            or usage.get("copyright_status") != "official_sample"
            or usage.get("private_only") is not True
        ):
            raise IntegrityError("official manifest usage boundary is invalid")

        catalog_assets = {asset.asset_id: asset for asset in catalog.assets}
        for exercise in pack.exercises:
            if exercise.copyright_status != "official_sample" or not exercise.private_only:
                raise IntegrityError("official bank contains an incorrectly classified exercise")
            if not exercise.public_resource_refs:
                raise IntegrityError("official exercise has no locked source resource")
            for reference in exercise.public_resource_refs:
                asset = catalog_assets.get(reference.asset_id)
                if (
                    asset is None
                    or reference.relative_path != asset.relative_path
                    or reference.media_type != asset.media_type
                ):
                    raise IntegrityError("official exercise resource does not match the locked catalog")

        for asset in catalog.assets:
            verify_file(safe_pack_path(pack.resource_root, asset.relative_path), asset)
    except (CatalogError, IntegrityError, OSError, ValueError) as exc:
        return "failed", str(exc)
    return "verified", None


def _sources_status(paths: WorkspacePaths, as_json: bool) -> int:
    repository = BankRepository.load(paths)
    packs: list[dict[str, object]] = []
    for pack in repository.packs:
        available_exercises = repository.list(
            ExerciseFilters(pack_id=pack.pack_id, available_only=True)
        )
        source_classes = {exercise.copyright_status for exercise in pack.exercises}
        declared_source_class = (
            next(iter(source_classes)) if len(source_classes) == 1 else "mixed"
        )
        integrity_status = "not_applicable"
        integrity_issue: str | None = None
        if "official_sample" in source_classes:
            if source_classes != {"official_sample"}:
                integrity_status = "failed"
                integrity_issue = "official_sample cannot be mixed with another source class"
            else:
                integrity_status, integrity_issue = _verify_locked_official_pack(paths, pack)
        if integrity_status == "failed":
            source_class = "invalid"
            available_exercises = ()
        else:
            source_class = declared_source_class
        manifest_created_at = pack.manifest.get("created_at")
        verified_at = (
            manifest_created_at
            if isinstance(manifest_created_at, str)
            else pack.document.generated_at
        )
        packs.append(
            {
                "source_pack_id": pack.pack_id,
                "source_class": source_class,
                "declared_source_class": declared_source_class,
                "integrity_status": integrity_status,
                "integrity_issue": integrity_issue,
                "skills": sorted({exercise.skill for exercise in available_exercises}),
                "available": bool(available_exercises),
                "available_exercise_count": len(available_exercises),
                "exercise_count": len(pack.exercises),
                "private_only": pack.document.private_only,
                "verified_at": verified_at,
            }
        )
    result = {"schema_version": "source-status.v1", "packs": packs}
    if as_json:
        print(_json(result))
    else:
        for pack in packs:
            availability = f"{pack['available_exercise_count']}/{pack['exercise_count']} available"
            skills = ", ".join(pack["skills"])
            print(
                f"{pack['source_pack_id']}: {pack['source_class']}; "
                f"{availability}; {skills}"
            )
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
        if args.command == "sources" and args.source_command == "status":
            return _sources_status(paths, args.as_json)
        raise WorkbenchError("unsupported command")
    except WorkbenchError as exc:
        print(_json(exc.as_dict()), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
