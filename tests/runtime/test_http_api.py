from __future__ import annotations

import http.client
import json
import shutil
import tempfile
import threading
import unittest
from pathlib import Path
from uuid import uuid4

from runtime.http_server import create_server
from runtime.service import WorkbenchService
from runtime.settings import WorkspacePaths


ROOT = Path(__file__).resolve().parents[2]


def contains_private_key(value: object) -> bool:
    forbidden = {"accepted", "answer_key", "exact_key", "relative_path", "source_url", "landing_url", "terms_url"}
    if isinstance(value, dict):
        return any(str(key).casefold() in forbidden or contains_private_key(item) for key, item in value.items())
    if isinstance(value, list):
        return any(contains_private_key(item) for item in value)
    return False


class HttpApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        shutil.copytree(ROOT / "data" / "fixtures", root / "data" / "fixtures")
        (root / "data" / "generated").mkdir(parents=True)
        (root / "data" / "history").mkdir(parents=True)
        (root / "private-materials" / "official").mkdir(parents=True)
        (root / "app" / "dist").mkdir(parents=True)
        (root / "app" / "index.html").write_text("<!doctype html><main>local app</main>", encoding="utf-8")
        (root / "app" / "styles.css").write_text("body { color: black; }", encoding="utf-8")
        (root / "app" / "dist" / "main.js").write_text("export {};", encoding="utf-8")
        paths = WorkspacePaths.from_project_root(root)
        self.service = WorkbenchService.from_paths(paths)
        self.server = create_server(paths=paths, port=0, service=self.service)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        self.temp.cleanup()

    def request(
        self,
        method: str,
        path: str,
        *,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        payload = response.read()
        result = response.status, {key.casefold(): value for key, value in response.getheaders()}, payload
        connection.close()
        return result

    def json_request(self, method: str, path: str, **kwargs: object) -> tuple[int, dict[str, str], object]:
        status, headers, payload = self.request(method, path, **kwargs)
        return status, headers, json.loads(payload.decode("utf-8"))

    def test_catalog_detail_redacts_answers_and_paths(self) -> None:
        status, headers, payload = self.json_request("GET", "/api/v1/exercises?exam_variant=academic")
        self.assertEqual(status, 200)
        self.assertEqual(headers["cache-control"], "no-store")
        items = payload["items"]
        self.assertEqual({item["skill"] for item in items}, {"listening", "reading", "writing", "speaking"})
        exercise_id = items[0]["exercise_id"]
        status, _, detail = self.json_request("GET", f"/api/v1/exercises/{exercise_id}")
        self.assertEqual(status, 200)
        self.assertFalse(contains_private_key(detail))
        for resource in detail["exercise"]["resources"]:
            self.assertTrue(resource["url"].startswith("/api/v1/"))

    def test_submit_is_idempotent_and_progress_updates(self) -> None:
        exercise = self.service.repository.list()[0]
        answers = {field.field_id: ([] if field.kind == "multi_choice" else "") for field in exercise.response_fields}
        payload = {
            "schema_version": "attempt.v1",
            "client_submission_id": str(uuid4()),
            "exercise_id": exercise.exercise_id,
            "started_at": "2026-07-22T08:00:00Z",
            "duration_seconds": 12,
            "answers": answers,
            "learner_notes": "本地测试",
        }
        encoded = json.dumps(payload).encode("utf-8")
        headers = {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{self.port}"}
        first, _, first_body = self.json_request("POST", "/api/v1/attempts", body=encoded, headers=headers)
        second, _, second_body = self.json_request("POST", "/api/v1/attempts", body=encoded, headers=headers)
        self.assertEqual((first, second), (201, 200))
        self.assertEqual(first_body["attempt"]["attempt_id"], second_body["attempt"]["attempt_id"])
        status, _, progress = self.json_request("GET", "/api/v1/progress")
        self.assertEqual(status, 200)
        self.assertEqual(progress["attempt_count"], 1)

    def test_resource_supports_single_range(self) -> None:
        listening = next(item for item in self.service.repository.list() if item.skill == "listening")
        detail = self.service.get_exercise(listening.exercise_id)
        asset_id = detail["resources"][0]["asset_id"]
        path = f"/api/v1/exercises/{listening.exercise_id}/resources/{asset_id}"
        status, headers, body = self.request("GET", path, headers={"Range": "bytes=0-15"})
        self.assertEqual(status, 206)
        self.assertEqual(len(body), 16)
        self.assertTrue(headers["content-range"].startswith("bytes 0-15/"))
        invalid, _, _ = self.request("GET", path, headers={"Range": "bytes=999999999-"})
        self.assertEqual(invalid, 416)

    def test_rejects_host_origin_media_type_and_large_body(self) -> None:
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        connection.putrequest("GET", "/api/v1/health", skip_host=True)
        connection.putheader("Host", "evil.example")
        connection.endheaders()
        response = connection.getresponse()
        self.assertEqual(response.status, 403)
        response.read()
        connection.close()

        status, _, _ = self.request(
            "POST",
            "/api/v1/attempts",
            body=b"{}",
            headers={"Content-Type": "text/plain"},
        )
        self.assertEqual(status, 415)
        status, _, _ = self.request(
            "POST",
            "/api/v1/attempts",
            body=b"{}",
            headers={"Content-Type": "application/json", "Origin": "https://evil.example"},
        )
        self.assertEqual(status, 403)
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        connection.putrequest("POST", "/api/v1/attempts")
        connection.putheader("Content-Type", "application/json")
        connection.putheader("Content-Length", str(1024 * 1024 + 1))
        connection.endheaders()
        response = connection.getresponse()
        self.assertEqual(response.status, 413)
        response.read()
        connection.close()

    def test_static_shell_has_local_security_headers(self) -> None:
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"local app", body)
        self.assertIn("default-src 'self'", headers["content-security-policy"])
        status, _, body = self.request("GET", "/assets/main.js")
        self.assertEqual(status, 200)
        self.assertEqual(body, b"export {};")


if __name__ == "__main__":
    unittest.main()
