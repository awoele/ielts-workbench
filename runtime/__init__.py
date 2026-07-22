"""Local, dependency-free runtime for the IELTS Workbench."""

from .errors import (
    DuplicateExerciseError,
    NotFoundError,
    ResourceUnavailableError,
    UnsafePathError,
    ValidationError,
    WorkbenchError,
)

__all__ = [
    "DuplicateExerciseError",
    "NotFoundError",
    "ResourceUnavailableError",
    "UnsafePathError",
    "ValidationError",
    "WorkbenchError",
]

__version__ = "0.1.0"
