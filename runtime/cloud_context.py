"""Optional read-only cloud evidence for the local IELTS coaching Skill.

The normal runtime remains local-first.  This module is selected by
``runtime.ps1`` only when either cloud environment variable is present; every
configuration, transport, or schema failure falls back to the append-only
local history.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .attempts import (
    AttemptStore,
    HistoryReadIssue,
    attempt_record_from_cloud,
    attempt_record_to_dict,
)
from .models import AttemptRecord
from .reports import build_progress, progress_to_dict
from .settings import WorkspacePaths
from .validation import SKILLS

CLOUD_URL_ENV = "IELTS_CLOUD_URL"
CLOUD_TOKEN_ENV = "IELTS_CLOUD_READ_TOKEN"
CLOUD_PAGE_LIMIT = 25
CLOUD_RECORD_LIMIT = 1000
MAX_RESPONSE_BYTES = 32 * 1024 * 1024
DEFAULT_TIMEOUT_SECONDS = 4.0
MIN_TIMEOUT_SECONDS = 0.01
MAX_TIMEOUT_SECONDS = 10.0
_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}


class CloudContextError(Exception):
    """A sanitized cloud-read failure safe to expose as a fallback reason."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class EvidenceWarning:
    code: str
    message: str

    def as_dict(self) -> dict[str, str]:
        return {"code": self.code, "message": self.message}


@dataclass(frozen=True)
class CloudRead:
    records: tuple[AttemptRecord, ...]
    sync_sequence: int
    truncated: bool


@dataclass(frozen=True)
class RuntimeEvidence:
    source: str
    records: tuple[AttemptRecord, ...]
    sync_sequence: int | None = None
    warning: EvidenceWarning | None = None
    history_issues: tuple[HistoryReadIssue, ...] = ()


class _NoRedirect(HTTPRedirectHandler):
    """Keep the bearer token on the configured origin only."""

    def redirect_request(
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> None:
        return None


def _is_int(value: object) -> bool:
    return type(value) is int


def _required_identifier(value: object, field: str) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > 256:
        raise CloudContextError(
            "cloud_schema_invalid",
            f"Cloud response field {field} is invalid; using local history.",
        )
    return value


def _timestamp(value: object, field: str) -> str:
    if not isinstance(value, str):
        raise CloudContextError(
            "cloud_schema_invalid",
            f"Cloud response field {field} is invalid; using local history.",
        )
    normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise CloudContextError(
            "cloud_schema_invalid",
            f"Cloud response field {field} is invalid; using local history.",
        ) from exc
    if parsed.tzinfo is None:
        raise CloudContextError(
            "cloud_schema_invalid",
            f"Cloud response field {field} is invalid; using local history.",
        )
    return value


def _strict_keys(value: Mapping[str, Any], expected: set[str], label: str) -> None:
    if set(value) != expected:
        raise CloudContextError(
            "cloud_schema_invalid",
            f"Cloud {label} schema is invalid; using local history.",
        )


def _validated_record(value: object) -> dict[str, Any]:
    if not isinstance(value, Mapping):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud attempt schema is invalid; using local history.",
        )
    _strict_keys(
        value,
        {
            "attempt_id",
            "practice_id",
            "title",
            "skill",
            "marking_mode",
            "submitted_at",
            "received_at",
            "server_sequence",
            "correct",
            "total",
            "question_results",
        },
        "attempt",
    )
    attempt_id = _required_identifier(value.get("attempt_id"), "attempt_id")
    practice_id = _required_identifier(value.get("practice_id"), "practice_id")
    title = value.get("title")
    if title is not None and (
        not isinstance(title, str) or len(title) > 1000
    ):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response field title is invalid; using local history.",
        )
    skill = value.get("skill")
    if skill is not None and skill not in SKILLS:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response field skill is invalid; using local history.",
        )
    marking_mode = value.get("marking_mode")
    if marking_mode not in {"server_marked", "legacy_device", "self_marked"}:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response field marking_mode is invalid; using local history.",
        )
    submitted_at = _timestamp(value.get("submitted_at"), "submitted_at")
    received_at = _timestamp(value.get("received_at"), "received_at")
    sequence = value.get("server_sequence")
    correct = value.get("correct")
    total = value.get("total")
    if not _is_int(sequence) or sequence < 1:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response sequence is invalid; using local history.",
        )
    if (
        not _is_int(correct)
        or not _is_int(total)
        or total < 0
        or total > 500
        or correct < 0
        or correct > total
    ):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response counts are invalid; using local history.",
        )
    results = value.get("question_results")
    if not isinstance(results, list) or len(results) != total:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud question results are invalid; using local history.",
        )
    parsed_results: list[dict[str, Any]] = []
    question_ids: set[str] = set()
    correct_results = 0
    for result in results:
        if not isinstance(result, Mapping):
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud question result schema is invalid; using local history.",
            )
        _strict_keys(result, {"question_id", "task_type", "correct"}, "question result")
        question_id = _required_identifier(result.get("question_id"), "question_id")
        if question_id in question_ids:
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud question result IDs are invalid; using local history.",
            )
        question_ids.add(question_id)
        task_type = result.get("task_type")
        if task_type is not None and (
            not isinstance(task_type, str)
            or not task_type.strip()
            or len(task_type) > 256
        ):
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud task type is invalid; using local history.",
            )
        result_correct = result.get("correct")
        if type(result_correct) is not bool:
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud correctness evidence is invalid; using local history.",
            )
        correct_results += int(result_correct)
        parsed_results.append(
            {
                "question_id": question_id,
                "task_type": task_type,
                "correct": result_correct,
            }
        )
    if correct_results != correct:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud correctness counts are inconsistent; using local history.",
        )
    return {
        "attempt_id": attempt_id,
        "practice_id": practice_id,
        "title": title,
        "skill": skill,
        "marking_mode": marking_mode,
        "submitted_at": submitted_at,
        "received_at": received_at,
        "server_sequence": sequence,
        "correct": correct,
        "total": total,
        "question_results": parsed_results,
    }


def _validated_page(value: object, *, after: int, limit: int) -> dict[str, Any]:
    if not isinstance(value, Mapping):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response is not an object; using local history.",
        )
    _strict_keys(
        value,
        {
            "schema_version",
            "records",
            "next_after",
            "has_more",
            "sync_sequence",
        },
        "response",
    )
    if value.get("schema_version") != "attempt-list.v1":
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response schema is unsupported; using local history.",
        )
    records_raw = value.get("records")
    if not isinstance(records_raw, list) or len(records_raw) > limit:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response record batch is invalid; using local history.",
        )
    next_after = value.get("next_after")
    has_more = value.get("has_more")
    sync_sequence = value.get("sync_sequence")
    if (
        not _is_int(next_after)
        or next_after < 0
        or type(has_more) is not bool
        or not _is_int(sync_sequence)
        or sync_sequence < 0
        or next_after > sync_sequence
    ):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud response pagination is invalid; using local history.",
        )
    records = [_validated_record(record) for record in records_raw]
    sequences = [record["server_sequence"] for record in records]
    if any(sequence <= after for sequence in sequences) or sequences != sorted(set(sequences)):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud record ordering is invalid; using local history.",
        )
    if records and next_after != sequences[-1]:
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud pagination cursor is invalid; using local history.",
        )
    if has_more and (not records or next_after <= after):
        raise CloudContextError(
            "cloud_schema_invalid",
            "Cloud pagination cannot advance; using local history.",
        )
    return {
        "records": records,
        "next_after": next_after,
        "has_more": has_more,
        "sync_sequence": sync_sequence,
    }


def _attempts_endpoint(value: str) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > 2048:
        raise CloudContextError(
            "cloud_url_invalid",
            "Cloud URL is invalid; using local history.",
        )
    parsed = urlsplit(value.strip())
    scheme = parsed.scheme.casefold()
    host = parsed.hostname.casefold() if parsed.hostname else ""
    try:
        parsed.port
    except ValueError as exc:
        raise CloudContextError(
            "cloud_url_invalid",
            "Cloud URL is invalid; using local history.",
        ) from exc
    if (
        scheme not in {"https", "http"}
        or not host
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
        or (scheme == "http" and host not in _LOOPBACK_HOSTS)
    ):
        raise CloudContextError(
            "cloud_url_invalid",
            "Cloud URL must use HTTPS (HTTP is allowed only for localhost tests); using local history.",
        )
    path = parsed.path.rstrip("/")
    if path in {"", "/"}:
        path = "/api/v1/attempts"
    elif path.endswith("/api/v1"):
        path = f"{path}/attempts"
    elif not path.endswith("/api/v1/attempts"):
        raise CloudContextError(
            "cloud_url_invalid",
            "Cloud URL must be a site origin or the attempts endpoint; using local history.",
        )
    return urlunsplit((scheme, parsed.netloc, path, "", ""))


class CloudContextClient:
    """Read the bounded, append-only attempt ledger over one configured origin."""

    def __init__(
        self,
        cloud_url: str,
        read_token: str,
        *,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_records: int = CLOUD_RECORD_LIMIT,
    ) -> None:
        self.endpoint = _attempts_endpoint(cloud_url)
        if (
            not isinstance(read_token, str)
            or not read_token
            or len(read_token) > 4096
            or any(not 0x21 <= ord(character) <= 0x7E for character in read_token)
        ):
            raise CloudContextError(
                "cloud_configuration_incomplete",
                "Cloud read configuration is incomplete; using local history.",
            )
        if not MIN_TIMEOUT_SECONDS <= timeout_seconds <= MAX_TIMEOUT_SECONDS:
            raise ValueError(
                f"timeout_seconds must be between {MIN_TIMEOUT_SECONDS} and {MAX_TIMEOUT_SECONDS}"
            )
        if type(max_records) is not int or not 1 <= max_records <= CLOUD_RECORD_LIMIT:
            raise ValueError(f"max_records must be between 1 and {CLOUD_RECORD_LIMIT}")
        self._read_token = read_token
        self.timeout_seconds = timeout_seconds
        self.max_records = max_records
        self._opener = build_opener(_NoRedirect())

    def _fetch_page(
        self,
        after: int,
        limit: int,
        timeout_seconds: float,
    ) -> dict[str, Any]:
        target = f"{self.endpoint}?{urlencode({'after': after, 'limit': limit})}"
        request = Request(
            target,
            method="GET",
            headers={
                "Accept": "application/json",
                "Authorization": f"Bearer {self._read_token}",
                "User-Agent": "IELTS-Workbench/1.0",
            },
        )
        try:
            with self._opener.open(request, timeout=timeout_seconds) as response:
                status = getattr(response, "status", response.getcode())
                if status != 200:
                    raise CloudContextError(
                        "cloud_http_error",
                        "Cloud evidence request was rejected; using local history.",
                    )
                body = response.read(MAX_RESPONSE_BYTES + 1)
        except CloudContextError:
            raise
        except (TimeoutError, socket.timeout) as exc:
            raise CloudContextError(
                "cloud_timeout",
                "Cloud evidence request timed out; using local history.",
            ) from exc
        except HTTPError as exc:
            raise CloudContextError(
                "cloud_http_error",
                f"Cloud evidence request returned HTTP {exc.code}; using local history.",
            ) from exc
        except URLError as exc:
            if isinstance(exc.reason, (TimeoutError, socket.timeout)):
                raise CloudContextError(
                    "cloud_timeout",
                    "Cloud evidence request timed out; using local history.",
                ) from exc
            raise CloudContextError(
                "cloud_network_error",
                "Cloud evidence request failed; using local history.",
            ) from exc
        except OSError as exc:
            raise CloudContextError(
                "cloud_network_error",
                "Cloud evidence request failed; using local history.",
            ) from exc
        except ValueError as exc:
            raise CloudContextError(
                "cloud_configuration_invalid",
                "Cloud evidence request configuration is invalid; using local history.",
            ) from exc
        if len(body) > MAX_RESPONSE_BYTES:
            raise CloudContextError(
                "cloud_response_too_large",
                "Cloud evidence response exceeded the safety limit; using local history.",
            )
        try:
            decoded = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud evidence response is malformed; using local history.",
            ) from exc
        return _validated_page(decoded, after=after, limit=limit)

    def read(self) -> CloudRead:
        deadline = time.monotonic() + self.timeout_seconds

        def remaining_time() -> float:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise CloudContextError(
                    "cloud_timeout",
                    "Cloud evidence request timed out; using local history.",
                )
            return remaining

        def fetch(after: int, limit: int) -> dict[str, Any]:
            page = self._fetch_page(after, limit, remaining_time())
            # A response that arrived after the total read deadline must not be
            # accepted merely because one socket operation stayed active.
            remaining_time()
            return page

        raw_records: list[dict[str, Any]] = []
        attempt_ids: set[str] = set()

        first_page = fetch(0, min(CLOUD_PAGE_LIMIT, self.max_records))
        sync_sequence = first_page["sync_sequence"]
        tail_window = sync_sequence > self.max_records
        if tail_window:
            # The API cursor is the stable server sequence. Starting at the
            # tail boundary ensures a bounded read contains the newest window,
            # rather than silently returning only the oldest 1,000 attempts.
            after = max(0, sync_sequence - self.max_records)
            has_more = True
        else:
            for record in first_page["records"]:
                attempt_id = record["attempt_id"]
                if attempt_id in attempt_ids:
                    raise CloudContextError(
                        "cloud_schema_invalid",
                        "Cloud response contains duplicate attempts; using local history.",
                    )
                attempt_ids.add(attempt_id)
                raw_records.append(record)
            after = first_page["next_after"]
            has_more = first_page["has_more"]

        while has_more and len(raw_records) < self.max_records:
            record_limit = min(
                CLOUD_PAGE_LIMIT, self.max_records - len(raw_records)
            )
            page = fetch(after, record_limit)
            sync_sequence = max(sync_sequence, page["sync_sequence"])
            for record in page["records"]:
                attempt_id = record["attempt_id"]
                if attempt_id in attempt_ids:
                    raise CloudContextError(
                        "cloud_schema_invalid",
                        "Cloud response contains duplicate attempts; using local history.",
                    )
                attempt_ids.add(attempt_id)
                raw_records.append(record)
            has_more = page["has_more"]
            after = page["next_after"]
        try:
            remaining_time()
            mapped = tuple(attempt_record_from_cloud(record) for record in raw_records)
            remaining_time()
        except (KeyError, TypeError, ValueError) as exc:
            raise CloudContextError(
                "cloud_schema_invalid",
                "Cloud attempt mapping failed; using local history.",
            ) from exc
        return CloudRead(mapped, sync_sequence, tail_window or has_more)


def _local_evidence(
    history_path: Path | str,
    *,
    warning: EvidenceWarning | None = None,
) -> RuntimeEvidence:
    store = AttemptStore(history_path)
    records = tuple(store.iter_valid())
    return RuntimeEvidence(
        source="local",
        records=records,
        warning=warning,
        history_issues=store.last_read_issues,
    )


def read_runtime_evidence(
    history_path: Path | str,
    *,
    environment: Mapping[str, str] | None = None,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    max_records: int = CLOUD_RECORD_LIMIT,
) -> RuntimeEvidence:
    """Read cloud attempts when configured, otherwise return local history.

    No cloud failure escapes this boundary.  The returned warning contains only
    stable codes and sanitized text, never the bearer token or request headers.
    """

    env = os.environ if environment is None else environment
    cloud_url = env.get(CLOUD_URL_ENV, "")
    read_token = env.get(CLOUD_TOKEN_ENV, "")
    if not cloud_url and not read_token:
        return _local_evidence(history_path)
    if not cloud_url or not read_token:
        return _local_evidence(
            history_path,
            warning=EvidenceWarning(
                "cloud_configuration_incomplete",
                "Cloud read configuration is incomplete; local history was used.",
            ),
        )
    try:
        result = CloudContextClient(
            cloud_url,
            read_token,
            timeout_seconds=timeout_seconds,
            max_records=max_records,
        ).read()
    except CloudContextError as exc:
        return _local_evidence(
            history_path,
            warning=EvidenceWarning(exc.code, exc.message),
        )
    warning = (
        EvidenceWarning(
            "cloud_records_truncated",
            f"Cloud evidence was limited to {max_records} records.",
        )
        if result.truncated
        else None
    )
    return RuntimeEvidence(
        source="cloud",
        records=result.records,
        sync_sequence=result.sync_sequence,
        warning=warning,
    )


def _json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _emit_metadata(evidence: RuntimeEvidence, *, always: bool = False) -> None:
    warnings: list[dict[str, object]] = []
    if evidence.warning is not None:
        warnings.append(
            {
                **evidence.warning.as_dict(),
                "evidence_source": evidence.source,
            }
        )
    if evidence.history_issues:
        warnings.append(
            {
                "code": "history_records_skipped",
                "message": "One or more invalid history lines were skipped; results are incomplete.",
                "skipped_records": len(evidence.history_issues),
                "issues": [
                    {"line_number": issue.line_number, "message": issue.message}
                    for issue in evidence.history_issues
                ],
            }
        )
    if warnings:
        payload: dict[str, object] = (
            {"warning": warnings[0]}
            if len(warnings) == 1
            else {"warnings": warnings}
        )
        print(_json(payload), file=sys.stderr)
    elif always:
        print(
            _json(
                {
                    "evidence": {
                        "source": evidence.source,
                        "cloud_sync_sequence": evidence.sync_sequence,
                    }
                }
            ),
            file=sys.stderr,
        )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m runtime.cloud_context")
    subcommands = parser.add_subparsers(dest="command", required=True)
    report = subcommands.add_parser("report")
    report.add_argument("--json", action="store_true", dest="as_json")
    attempts = subcommands.add_parser("attempts")
    attempt_commands = attempts.add_subparsers(dest="attempt_command", required=True)
    attempt_list = attempt_commands.add_parser("list")
    attempt_list.add_argument("--json", action="store_true", dest="as_json")
    attempt_list.add_argument("--limit", type=int, default=20)
    attempt_list.add_argument("--skill", choices=sorted(SKILLS))
    return parser


def _report(paths: WorkspacePaths, as_json: bool) -> int:
    evidence = read_runtime_evidence(paths.history_file)
    summary = build_progress(evidence.records)
    warning = evidence.warning.as_dict() if evidence.warning else None
    result = progress_to_dict(
        summary,
        evidence_source=evidence.source,
        evidence_warning=warning,
        cloud_sync_sequence=evidence.sync_sequence,
    )
    if as_json:
        print(_json(result))
    else:
        print(f"Evidence source: {evidence.source}")
        print(f"Attempts: {summary.attempt_count}")
        for row in summary.by_skill:
            accuracy = (
                "no objective evidence"
                if row.objective_accuracy is None
                else f"{row.objective_accuracy:.1%}"
            )
            print(f"{row.skill}: {row.attempt_count} attempt(s), {accuracy}")
    _emit_metadata(evidence)
    return 0


def _attempts_list(
    paths: WorkspacePaths,
    limit: int,
    skill: str | None,
    as_json: bool,
) -> int:
    if not 1 <= limit <= 1000:
        raise SystemExit("--limit must be between 1 and 1000")
    evidence = read_runtime_evidence(paths.history_file)
    filtered = [
        record for record in evidence.records if skill is None or record.skill == skill
    ]
    records = tuple(reversed(filtered[-limit:]))
    if as_json:
        print(_json([attempt_record_to_dict(record) for record in records]))
    else:
        print(f"Evidence source: {evidence.source}")
        for record in records:
            print(
                f"{record.submitted_at} {record.skill} "
                f"{record.exercise_id} {record.attempt_id}"
            )
    _emit_metadata(evidence, always=as_json)
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    paths = WorkspacePaths.default()
    if args.command == "report":
        return _report(paths, args.as_json)
    if args.command == "attempts" and args.attempt_command == "list":
        return _attempts_list(paths, args.limit, args.skill, args.as_json)
    raise SystemExit("unsupported command")


if __name__ == "__main__":
    raise SystemExit(main())
