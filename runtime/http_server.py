"""Private localhost HTTP adapter for the IELTS Workbench service."""

from __future__ import annotations

import json
import mimetypes
import re
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlsplit

from .attempts import attempt_record_to_dict
from .banks import ExerciseFilters
from .errors import (
    NotFoundError,
    ResourceUnavailableError,
    UnsafePathError,
    ValidationError,
    WorkbenchError,
)
from .service import WorkbenchService
from .settings import WorkspacePaths

MAX_JSON_BODY = 1024 * 1024
LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost"})
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "img-src 'self' data:; media-src 'self'; connect-src 'self'; "
    "object-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
)
_RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


class LocalThreadingHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _local_host_header(value: str | None) -> bool:
    if not value or any(character in value for character in "\r\n/@"):
        return False
    try:
        parsed = urlsplit(f"//{value}")
        return parsed.hostname is not None and parsed.hostname.casefold() in LOCAL_HOSTS
    except ValueError:
        return False


def _origin_allowed(origin: str | None, host: str | None) -> bool:
    if origin is None:
        return True
    if not host:
        return False
    try:
        parsed = urlsplit(origin)
    except ValueError:
        return False
    return (
        parsed.scheme == "http"
        and parsed.hostname is not None
        and parsed.hostname.casefold() in LOCAL_HOSTS
        and parsed.netloc.casefold() == host.casefold()
        and not parsed.username
        and not parsed.password
        and not parsed.path.strip("/")
        and not parsed.query
        and not parsed.fragment
    )


def _json_bytes(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _http_status(error: WorkbenchError) -> int:
    if isinstance(error, (NotFoundError, ResourceUnavailableError)):
        return HTTPStatus.NOT_FOUND
    if isinstance(error, UnsafePathError):
        return HTTPStatus.FORBIDDEN
    if isinstance(error, ValidationError):
        return HTTPStatus.BAD_REQUEST
    return HTTPStatus.INTERNAL_SERVER_ERROR


def _parse_range(value: str, size: int) -> tuple[int, int] | None:
    match = _RANGE.fullmatch(value.strip())
    if not match or "," in value or size <= 0:
        return None
    start_text, end_text = match.groups()
    if not start_text and not end_text:
        return None
    if not start_text:
        suffix = int(end_text)
        if suffix <= 0:
            return None
        start = max(0, size - suffix)
        return start, size - 1
    start = int(start_text)
    end = size - 1 if not end_text else int(end_text)
    if start >= size or end < start:
        return None
    return start, min(end, size - 1)


def _safe_static(root: Path, relative: str) -> Path | None:
    decoded = unquote(relative)
    if not decoded or "\\" in decoded or "\x00" in decoded:
        return None
    parts = decoded.split("/")
    if any(part in ("", ".", "..") for part in parts):
        return None
    try:
        resolved_root = root.resolve(strict=True)
        candidate = root.joinpath(*parts).resolve(strict=True)
        candidate.relative_to(resolved_root)
    except (FileNotFoundError, ValueError, OSError):
        return None
    return candidate if candidate.is_file() else None


def make_handler(service: WorkbenchService) -> type[BaseHTTPRequestHandler]:
    class WorkbenchHandler(BaseHTTPRequestHandler):
        server_version = "LocalIELTSWorkbench/0.1"
        sys_version = ""

        def log_message(self, format: str, *args: object) -> None:
            del format, args

        def _security_headers(self, *, api: bool) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Content-Security-Policy", CSP)
            if api:
                self.send_header("Cache-Control", "no-store")

        def _send_bytes(
            self,
            status: int,
            body: bytes,
            content_type: str,
            *,
            api: bool = False,
            extra_headers: dict[str, str] | None = None,
        ) -> None:
            self.send_response(status)
            self._security_headers(api=api)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            for key, value in (extra_headers or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)

        def _send_json(self, status: int, value: object) -> None:
            self._send_bytes(
                status,
                _json_bytes(value),
                "application/json; charset=utf-8",
                api=True,
            )

        def _error(self, status: int, code: str, message: str) -> None:
            self._send_json(
                status,
                {"error": {"code": code, "message": message, "fields": {}}},
            )

        def _guard_host(self) -> bool:
            if _local_host_header(self.headers.get("Host")):
                return True
            self._error(HTTPStatus.FORBIDDEN, "forbidden_host", "Only localhost requests are accepted.")
            return False

        def _dispatch_error(self, error: Exception) -> None:
            if isinstance(error, WorkbenchError):
                self._send_json(_http_status(error), error.as_dict())
                return
            self._error(HTTPStatus.INTERNAL_SERVER_ERROR, "internal_error", "The local request failed.")

        def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
            if not self._guard_host():
                return
            try:
                parsed = urlsplit(self.path)
                if parsed.path.startswith("/api/v1/"):
                    self._get_api(parsed.path, parse_qs(parsed.query, keep_blank_values=True))
                else:
                    self._get_static(parsed.path, parsed.query)
            except Exception as error:  # Boundary: translate all failures to local JSON.
                self._dispatch_error(error)

        def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
            if not self._guard_host():
                return
            if not _origin_allowed(self.headers.get("Origin"), self.headers.get("Host")):
                self._error(HTTPStatus.FORBIDDEN, "forbidden_origin", "The browser origin is not local.")
                return
            parsed = urlsplit(self.path)
            if parsed.path != "/api/v1/attempts" or parsed.query:
                self._error(HTTPStatus.NOT_FOUND, "not_found", "Endpoint not found.")
                return
            content_type = self.headers.get_content_type()
            if content_type != "application/json":
                self._error(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported_media_type", "Content-Type must be application/json.")
                return
            length_text = self.headers.get("Content-Length")
            try:
                length = int(length_text) if length_text is not None else -1
            except ValueError:
                length = -1
            if length < 0:
                self._error(HTTPStatus.LENGTH_REQUIRED, "length_required", "Content-Length is required.")
                return
            if length > MAX_JSON_BODY:
                self._error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "body_too_large", "JSON body exceeds 1 MiB.")
                return
            try:
                raw = self.rfile.read(length)
                payload = json.loads(raw.decode("utf-8"))
                result = service.submit_attempt(payload)
                self._send_json(
                    HTTPStatus.OK if result.replayed else HTTPStatus.CREATED,
                    {"attempt": attempt_record_to_dict(result.record), "replayed": result.replayed},
                )
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._error(HTTPStatus.BAD_REQUEST, "invalid_json", "Body must be valid UTF-8 JSON.")
            except Exception as error:
                self._dispatch_error(error)

        def _get_api(self, path: str, query: dict[str, list[str]]) -> None:
            if path == "/api/v1/health":
                self._require_no_query(query)
                self._send_json(HTTPStatus.OK, service.health())
                return
            if path == "/api/v1/progress":
                self._require_no_query(query)
                self._send_json(HTTPStatus.OK, service.progress())
                return
            if path == "/api/v1/exercises":
                allowed = {"exam_variant", "skill", "part", "pack_id"}
                self._require_query_keys(query, allowed)
                filters = ExerciseFilters(
                    exam_variant=self._one(query, "exam_variant"),
                    skill=self._one(query, "skill"),
                    part=self._one(query, "part"),
                    pack_id=self._one(query, "pack_id"),
                )
                self._send_json(HTTPStatus.OK, {"items": service.list_exercises(filters)})
                return
            if path == "/api/v1/attempts":
                allowed = {"limit", "skill", "exercise_id"}
                self._require_query_keys(query, allowed)
                limit_text = self._one(query, "limit")
                try:
                    limit = 50 if limit_text is None else int(limit_text)
                except ValueError as exc:
                    raise ValidationError("limit must be an integer", fields={"limit": "invalid"}) from exc
                items = service.list_attempts(
                    limit=limit,
                    skill=self._one(query, "skill"),
                    exercise_id=self._one(query, "exercise_id"),
                )
                self._send_json(HTTPStatus.OK, {"items": items})
                return

            segments = [unquote(segment) for segment in path.split("/") if segment]
            if len(segments) == 4 and segments[:3] == ["api", "v1", "exercises"]:
                self._require_no_query(query)
                self._send_json(HTTPStatus.OK, {"exercise": service.get_exercise(segments[3])})
                return
            if len(segments) == 6 and segments[:3] == ["api", "v1", "exercises"] and segments[4] == "resources":
                self._require_no_query(query)
                self._send_resource(segments[3], segments[5])
                return
            if len(segments) == 4 and segments[:3] == ["api", "v1", "attempts"]:
                self._require_no_query(query)
                self._send_json(HTTPStatus.OK, {"attempt": service.get_attempt(segments[3])})
                return
            raise NotFoundError("endpoint not found")

        def _one(self, query: dict[str, list[str]], key: str) -> str | None:
            values = query.get(key)
            if values is None:
                return None
            if len(values) != 1 or not values[0]:
                raise ValidationError(f"{key} must have one non-empty value", fields={key: "invalid"})
            return values[0]

        def _require_query_keys(self, query: dict[str, list[str]], allowed: set[str]) -> None:
            unknown = sorted(set(query).difference(allowed))
            if unknown:
                raise ValidationError("unknown query parameters", fields={key: "unknown" for key in unknown})

        def _require_no_query(self, query: dict[str, list[str]]) -> None:
            self._require_query_keys(query, set())

        def _send_resource(self, exercise_id: str, asset_id: str) -> None:
            resource = service.resolve_resource(exercise_id, asset_id)
            range_value = self.headers.get("Range")
            if range_value:
                selected = _parse_range(range_value, resource.size)
                if selected is None:
                    self._send_bytes(
                        HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
                        b"",
                        resource.media_type,
                        api=True,
                        extra_headers={"Content-Range": f"bytes */{resource.size}"},
                    )
                    return
                start, end = selected
                length = end - start + 1
                with resource.path.open("rb") as stream:
                    stream.seek(start)
                    body = stream.read(length)
                self._send_bytes(
                    HTTPStatus.PARTIAL_CONTENT,
                    body,
                    resource.media_type,
                    api=True,
                    extra_headers={
                        "Accept-Ranges": "bytes",
                        "Content-Range": f"bytes {start}-{end}/{resource.size}",
                        "Content-Disposition": f"inline; filename*=UTF-8''{quote(resource.filename)}",
                    },
                )
                return
            body = resource.path.read_bytes()
            self._send_bytes(
                HTTPStatus.OK,
                body,
                resource.media_type,
                api=True,
                extra_headers={
                    "Accept-Ranges": "bytes",
                    "Content-Disposition": f"inline; filename*=UTF-8''{quote(resource.filename)}",
                },
            )

        def _get_static(self, path: str, query: str) -> None:
            if query:
                raise NotFoundError("static resource not found")
            if path in ("", "/"):
                target = service.paths.app_root / "index.html"
            elif path == "/styles.css":
                target = service.paths.app_root / "styles.css"
            elif path.startswith("/assets/"):
                target = _safe_static(service.paths.app_dist, path[len("/assets/") :])
                if target is None:
                    raise NotFoundError("static resource not found")
            else:
                raise NotFoundError("static resource not found")
            if not target.is_file():
                raise NotFoundError("static resource not found")
            content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            if target.suffix == ".js":
                content_type = "text/javascript; charset=utf-8"
            elif target.suffix in {".html", ".css"}:
                content_type = f"{content_type}; charset=utf-8"
            self._send_bytes(HTTPStatus.OK, target.read_bytes(), content_type)

    return WorkbenchHandler


def create_server(
    *,
    paths: WorkspacePaths,
    port: int = 8765,
    service: WorkbenchService | None = None,
) -> LocalThreadingHTTPServer:
    if type(port) is not int or not 0 <= port <= 65535:
        raise ValidationError("port must be between 0 and 65535")
    resolved_service = service or WorkbenchService.from_paths(paths)
    return LocalThreadingHTTPServer(("127.0.0.1", port), make_handler(resolved_service))


def serve(*, paths: WorkspacePaths, port: int = 8765, open_browser: bool = True) -> int:
    server = create_server(paths=paths, port=port)
    actual_port = server.server_address[1]
    local_url = f"http://127.0.0.1:{actual_port}/"
    print(f"Local IELTS Workbench: {local_url}")
    if open_browser:
        webbrowser.open(local_url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopping Local IELTS Workbench.")
    finally:
        server.server_close()
    return 0
