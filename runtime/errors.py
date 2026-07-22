"""Domain errors shared by the CLI, service, and HTTP adapter."""

from __future__ import annotations

from collections.abc import Mapping


class WorkbenchError(Exception):
    """Base error with a stable machine-readable code."""

    code = "workbench_error"

    def __init__(self, message: str, *, fields: Mapping[str, str] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.fields = dict(fields or {})

    def as_dict(self) -> dict[str, object]:
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "fields": self.fields,
            }
        }


class ValidationError(WorkbenchError, ValueError):
    code = "invalid_request"


class DuplicateExerciseError(ValidationError):
    code = "duplicate_exercise"


class NotFoundError(WorkbenchError, KeyError):
    code = "not_found"


class UnsafePathError(WorkbenchError, ValueError):
    code = "unsafe_path"


class ResourceUnavailableError(WorkbenchError, FileNotFoundError):
    code = "resource_unavailable"
