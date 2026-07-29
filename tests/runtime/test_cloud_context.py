from __future__ import annotations

import json
import threading
import time
import unittest
from contextlib import redirect_stderr
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Callable
from urllib.parse import parse_qs, urlsplit
from uuid import NAMESPACE_URL, UUID, uuid5

from runtime.attempts import AttemptStore, HistoryReadIssue, attempt_record_to_dict
from runtime.cloud_context import (
    CLOUD_PAGE_LIMIT,
    CLOUD_RECORD_LIMIT,
    MAX_RESPONSE_BYTES,
    CloudContextClient,
    CloudContextError,
    EvidenceWarning,
    RuntimeEvidence,
    _emit_metadata,
    read_runtime_evidence,
)
from runtime.reports import build_progress


def _attempt(
    *,
    attempt_id: str = "cloud-attempt-1",
    marking_mode: str = "server_marked",
) -> dict[str, Any]:
    return {
        "attempt_id": attempt_id,
        "practice_id": "original-reading-coastal-drones-v1",
        "title": "Coastal Drones",
        "skill": "reading",
        "marking_mode": marking_mode,
        "submitted_at": "2026-07-29T10:00:00Z",
        "received_at": "2026-07-29T10:00:01Z",
        "server_sequence": 1,
        "correct": 1,
        "total": 2,
        "question_results": [
            {
                "question_id": "q1",
                "task_type": "true_false_not_given",
                "correct": True,
            },
            {
                "question_id": "q2",
                "task_type": "true_false_not_given",
                "correct": False,
            },
        ],
    }


def _page(*records: dict[str, Any]) -> dict[str, Any]:
    return {
        "schema_version": "attempt-list.v1",
        "records": list(records),
        "next_after": records[-1]["server_sequence"] if records else 0,
        "has_more": False,
        "sync_sequence": records[-1]["server_sequence"] if records else 0,
    }


def _sequenced_attempt(sequence: int) -> dict[str, Any]:
    attempt = _attempt(attempt_id=f"cloud-attempt-{sequence}")
    attempt["server_sequence"] = sequence
    return attempt


def _paginated(records: list[dict[str, Any]]) -> Callable[[str], object]:
    sync_sequence = records[-1]["server_sequence"] if records else 0

    def payload(path: str) -> object:
        query = parse_qs(urlsplit(path).query)
        after = int(query.get("after", ["0"])[0])
        limit = int(query.get("limit", ["100"])[0])
        remaining = [record for record in records if record["server_sequence"] > after]
        page_records = remaining[:limit]
        return {
            "schema_version": "attempt-list.v1",
            "records": page_records,
            "next_after": (
                page_records[-1]["server_sequence"] if page_records else after
            ),
            "has_more": len(remaining) > limit,
            "sync_sequence": sync_sequence,
        }

    return payload


def _local_record(
    attempt_id: str = "3b090d46-abab-4e6d-a238-cbbdf2fcfd26",
) -> dict[str, Any]:
    return {
        "schema_version": "attempt-record.v1",
        "attempt_id": attempt_id,
        "client_submission_id": "f3fcb1b1-1bb4-4621-ac51-469ce00c682b",
        "exercise_id": "synthetic.academic.reading.short.v1",
        "skill": "reading",
        "task_type": "sentence_completion",
        "started_at": "2026-07-29T08:00:00Z",
        "submitted_at": "2026-07-29T08:01:00Z",
        "duration_seconds": 60,
        "answers": {"q1": "April"},
        "learner_notes": "",
        "objective_score": {
            "answered_items": 1,
            "correct_items": 1,
            "accuracy": 1.0,
            "item_results": {"q1": True},
        },
        "ai_review_status": "not_required",
    }


class _Server:
    def __init__(
        self,
        payload: object | Callable[[str], object],
        *,
        status: int = 200,
        delay_seconds: float = 0,
    ) -> None:
        self.requests: list[dict[str, str]] = []
        requests = self.requests

        class Handler(BaseHTTPRequestHandler):
            def do_GET(handler_self) -> None:  # noqa: N802 - stdlib callback name
                requests.append(
                    {
                        "path": handler_self.path,
                        "authorization": handler_self.headers.get("Authorization", ""),
                        "accept": handler_self.headers.get("Accept", ""),
                        "user_agent": handler_self.headers.get("User-Agent", ""),
                    }
                )
                if delay_seconds:
                    time.sleep(delay_seconds)
                response_payload = (
                    payload(handler_self.path) if callable(payload) else payload
                )
                body = (
                    response_payload
                    if isinstance(response_payload, bytes)
                    else json.dumps(response_payload).encode("utf-8")
                )
                handler_self.send_response(status)
                handler_self.send_header("Content-Type", "application/json")
                handler_self.send_header("Content-Length", str(len(body)))
                handler_self.end_headers()
                try:
                    handler_self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    pass

            def log_message(self, format: str, *args: object) -> None:
                return

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def url(self) -> str:
        host, port = self.httpd.server_address
        return f"http://{host}:{port}"

    def __enter__(self) -> "_Server":
        self.thread.start()
        return self

    def __exit__(self, *args: object) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=2)


class CloudContextTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.history = Path(self.temp.name) / "history" / "attempts.v1.jsonl"

    def write_local(self, *records: dict[str, Any]) -> None:
        self.history.parent.mkdir(parents=True, exist_ok=True)
        self.history.write_text(
            "".join(json.dumps(record) + "\n" for record in records),
            encoding="utf-8",
        )

    def test_authenticated_cloud_read_maps_to_attempt_record_v1(self) -> None:
        token = "read-token-that-must-stay-private"
        with _Server(_page(_attempt())) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": token,
                },
            )

        self.assertEqual("cloud", evidence.source)
        self.assertIsNone(evidence.warning)
        self.assertEqual(1, evidence.sync_sequence)
        self.assertEqual(1, len(evidence.records))
        mapped = attempt_record_to_dict(evidence.records[0])
        self.assertEqual("attempt-record.v1", mapped["schema_version"])
        expected_id = str(
            uuid5(NAMESPACE_URL, "ielts-cloud-attempt:cloud-attempt-1")
        )
        self.assertEqual(expected_id, mapped["attempt_id"])
        UUID(mapped["attempt_id"])
        self.assertEqual("cloud_attempt_id=cloud-attempt-1", mapped["learner_notes"])
        self.assertEqual("original-reading-coastal-drones-v1", mapped["exercise_id"])
        self.assertEqual("true_false_not_given", mapped["task_type"])
        self.assertEqual(1, mapped["objective_score"]["correct_items"])
        self.assertNotIn("item_task_types", mapped["objective_score"])
        self.assertEqual({}, mapped["answers"])
        self.assertEqual(
            [
                {
                    "path": f"/api/v1/attempts?after=0&limit={CLOUD_PAGE_LIMIT}",
                    "authorization": f"Bearer {token}",
                    "accept": "application/json",
                    "user_agent": "IELTS-Workbench/1.0",
                }
            ],
            server.requests,
        )

        self.history.parent.mkdir(parents=True, exist_ok=True)
        self.history.write_text(json.dumps(mapped) + "\n", encoding="utf-8")
        self.assertEqual(expected_id, AttemptStore(self.history).list()[0].attempt_id)

    def test_mixed_cloud_attempt_preserves_per_question_task_type_evidence(self) -> None:
        attempt = _attempt()
        attempt["question_results"][1]["task_type"] = "multiple_choice"
        with _Server(_page(attempt)) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        record = evidence.records[0]
        self.assertEqual("mixed", record.task_type)
        self.assertEqual(
            {
                "q1": "true_false_not_given",
                "q2": "multiple_choice",
            },
            dict(record.objective_score.item_task_types),
        )
        weakest = build_progress(evidence.records).weakest
        self.assertIsNotNone(weakest)
        self.assertEqual("multiple_choice", weakest.task_type)
        self.assertEqual(1, weakest.evidence_items)

    def test_unanswered_cloud_items_do_not_become_weakness_evidence(self) -> None:
        attempt = _attempt()
        attempt["question_results"][1]["task_type"] = None
        attempt["question_results"][1]["correct"] = False
        attempt["correct"] = 1
        with _Server(_page(attempt)) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        score = evidence.records[0].objective_score
        self.assertIsNotNone(score)
        self.assertEqual(1, score.answered_items)
        self.assertEqual({"q1": True}, dict(score.item_results))
        weakest = build_progress(evidence.records).weakest
        self.assertIsNotNone(weakest)
        self.assertEqual("true_false_not_given", weakest.task_type)
        self.assertEqual(1.0, weakest.accuracy)

    def test_self_marked_cloud_record_is_not_promoted_to_objective_evidence(self) -> None:
        with _Server(_page(_attempt(marking_mode="self_marked"))) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        self.assertIsNone(evidence.records[0].objective_score)
        self.assertEqual("self_review_required", evidence.records[0].ai_review_status)

    def test_invalid_cloud_schema_uses_reliable_local_fallback(self) -> None:
        self.write_local(_local_record())
        with _Server({"schema_version": "wrong", "records": []}) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_schema_invalid", evidence.warning.code)
        self.assertEqual(
            "3b090d46-abab-4e6d-a238-cbbdf2fcfd26",
            evidence.records[0].attempt_id,
        )

    def test_malformed_json_uses_local_fallback(self) -> None:
        self.write_local(_local_record())
        with _Server(b"{not-json") as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_schema_invalid", evidence.warning.code)
        self.assertEqual(1, len(evidence.records))

    def test_timeout_is_bounded_and_uses_local_fallback(self) -> None:
        self.write_local(_local_record())
        with _Server(_page(_attempt()), delay_seconds=0.3) as server:
            started = time.monotonic()
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
                timeout_seconds=0.05,
            )
            elapsed = time.monotonic() - started

        self.assertLess(elapsed, 0.25)
        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_timeout", evidence.warning.code)

    def test_timeout_is_one_deadline_across_multiple_pages(self) -> None:
        self.write_local(_local_record())
        attempts = [
            _sequenced_attempt(sequence)
            for sequence in range(1, CLOUD_PAGE_LIMIT + 2)
        ]
        with _Server(_paginated(attempts), delay_seconds=0.04) as server:
            started = time.monotonic()
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
                timeout_seconds=0.065,
                max_records=len(attempts),
            )
            elapsed = time.monotonic() - started

        self.assertLess(elapsed, 0.12)
        self.assertGreaterEqual(len(server.requests), 2)
        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_timeout", evidence.warning.code)

    def test_record_cap_reads_the_newest_tail_window(self) -> None:
        attempts = [_sequenced_attempt(sequence) for sequence in range(1, 7)]
        with _Server(_paginated(attempts)) as server:
            result = CloudContextClient(
                server.url,
                "private",
                max_records=3,
            ).read()

        self.assertTrue(result.truncated)
        self.assertEqual(
            [
                "cloud_attempt_id=cloud-attempt-4",
                "cloud_attempt_id=cloud-attempt-5",
                "cloud_attempt_id=cloud-attempt-6",
            ],
            [record.learner_notes for record in result.records],
        )
        self.assertEqual(
            [
                "/api/v1/attempts?after=0&limit=3",
                "/api/v1/attempts?after=3&limit=3",
            ],
            [request["path"] for request in server.requests],
        )

    def test_partial_configuration_falls_back_without_exposing_token(self) -> None:
        token = "top-secret-read-token"
        evidence = read_runtime_evidence(
            self.history,
            environment={"IELTS_CLOUD_READ_TOKEN": token},
        )

        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_configuration_incomplete", evidence.warning.code)
        self.assertNotIn(token, evidence.warning.message)

    def test_http_is_allowed_only_for_loopback_test_servers(self) -> None:
        with self.assertRaises(CloudContextError) as raised:
            CloudContextClient("http://example.com", "private")
        self.assertEqual("cloud_url_invalid", raised.exception.code)

    def test_page_and_response_limits_are_bounded(self) -> None:
        self.assertEqual(1000, CLOUD_RECORD_LIMIT)
        with _Server(
            {
                **_page(),
                "records": [_attempt(attempt_id=f"a-{index}") for index in range(101)],
            }
        ) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )
        self.assertEqual("local", evidence.source)
        self.assertEqual("cloud_schema_invalid", evidence.warning.code)

    def test_valid_large_api_page_fits_the_response_safety_limit(self) -> None:
        records: list[dict[str, Any]] = []
        for sequence in range(1, 7):
            record = _sequenced_attempt(sequence)
            results = [
                {
                    "question_id": f"q{index:03d}-" + ("x" * 180),
                    "task_type": "sentence_completion_" + ("y" * 70),
                    "correct": index % 2 == 0,
                }
                for index in range(500)
            ]
            record["question_results"] = results
            record["total"] = len(results)
            record["correct"] = sum(int(result["correct"]) for result in results)
            records.append(record)
        payload = _page(*records)
        payload_bytes = json.dumps(payload).encode("utf-8")
        self.assertGreater(len(payload_bytes), 512 * 1024)
        self.assertLessEqual(len(payload_bytes), MAX_RESPONSE_BYTES)

        with _Server(payload) as server:
            evidence = read_runtime_evidence(
                self.history,
                environment={
                    "IELTS_CLOUD_URL": server.url,
                    "IELTS_CLOUD_READ_TOKEN": "private",
                },
            )

        self.assertEqual("cloud", evidence.source)
        self.assertEqual(6, len(evidence.records))

    def test_multiple_fallback_warnings_emit_one_json_document(self) -> None:
        stderr = StringIO()
        evidence = RuntimeEvidence(
            source="local",
            records=(),
            warning=EvidenceWarning("cloud_timeout", "Cloud timed out."),
            history_issues=(HistoryReadIssue(2, "invalid record"),),
        )
        with redirect_stderr(stderr):
            _emit_metadata(evidence)

        lines = stderr.getvalue().splitlines()
        self.assertEqual(1, len(lines))
        payload = json.loads(lines[0])
        self.assertEqual(
            ["cloud_timeout", "history_records_skipped"],
            [warning["code"] for warning in payload["warnings"]],
        )


if __name__ == "__main__":
    unittest.main()
