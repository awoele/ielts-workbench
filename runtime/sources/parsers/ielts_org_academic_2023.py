"""Reviewed page ranges for the hash-locked 2023 IELTS.org sample PDFs."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class IndexedTask:
    slug: str
    title: str
    skill: str
    exam_variant: str
    part: str
    task_type: str
    page_start: int
    page_end: int
    question_count: int
    duration_seconds: int
    document_asset_id: str
    audio_asset_id: str | None = None


LISTENING_TASKS = (
    IndexedTask("form-completion", "Form completion", "listening", "shared", "1", "form_completion", 3, 3, 8, 600, "listening-tasks-pdf", "listening-task-1-audio"),
    IndexedTask("multiple-choice", "Multiple choice", "listening", "shared", "1", "multiple_choice", 8, 8, 2, 300, "listening-tasks-pdf", "listening-task-2-audio"),
    IndexedTask("short-answer", "Short-answer questions", "listening", "shared", "2", "short_answer", 11, 11, 6, 600, "listening-tasks-pdf", "listening-task-3-audio"),
    IndexedTask("sentence-completion", "Sentence completion", "listening", "shared", "3", "sentence_completion", 14, 14, 4, 420, "listening-tasks-pdf", "listening-task-4-audio"),
    IndexedTask("matching-1", "Matching 1", "listening", "shared", "3", "matching", 18, 18, 5, 600, "listening-tasks-pdf", "listening-task-5-audio"),
    IndexedTask("matching-2", "Matching 2", "listening", "shared", "1", "matching", 22, 22, 4, 480, "listening-tasks-pdf", "listening-task-6-audio"),
    IndexedTask("plan-map-diagram", "Plan, map or diagram labelling", "listening", "shared", "2", "plan_map_diagram_labelling", 26, 26, 5, 600, "listening-tasks-pdf", "listening-task-7-audio"),
    IndexedTask("note-completion", "Note completion", "listening", "shared", "2", "note_completion", 29, 30, 10, 900, "listening-tasks-pdf", "listening-task-8-audio"),
)


READING_TASKS = (
    IndexedTask("matching-features", "Matching features", "reading", "academic", "Sample", "matching_features", 3, 4, 4, 600, "academic-reading-tasks-pdf"),
    IndexedTask("table-completion", "Table completion", "reading", "academic", "Sample", "table_completion", 6, 7, 5, 600, "academic-reading-tasks-pdf"),
    IndexedTask("flow-chart-completion", "Flow-chart completion", "reading", "academic", "Sample", "flow_chart_completion", 9, 10, 3, 600, "academic-reading-tasks-pdf"),
    IndexedTask("true-false-not-given", "True, False or Not Given", "reading", "academic", "Sample", "identifying_information", 12, 13, 3, 600, "academic-reading-tasks-pdf"),
    IndexedTask("matching-headings", "Matching headings", "reading", "academic", "Sample", "matching_headings", 15, 17, 7, 900, "academic-reading-tasks-pdf"),
    IndexedTask("matching-sentence-endings", "Matching sentence endings", "reading", "academic", "Sample", "matching_sentence_endings", 19, 21, 3, 720, "academic-reading-tasks-pdf"),
    IndexedTask("multiple-choice-many", "Multiple choice: more than one answer", "reading", "academic", "Sample", "multiple_choice", 24, 25, 2, 600, "academic-reading-tasks-pdf"),
    IndexedTask("multiple-choice-one", "Multiple choice: one answer", "reading", "academic", "Sample", "multiple_choice", 27, 28, 4, 600, "academic-reading-tasks-pdf"),
    IndexedTask("note-completion", "Note completion", "reading", "academic", "Sample", "note_completion", 30, 32, 6, 900, "academic-reading-tasks-pdf"),
    IndexedTask("sentence-completion", "Sentence completion", "reading", "academic", "Sample", "sentence_completion", 34, 36, 5, 900, "academic-reading-tasks-pdf"),
    IndexedTask("summary-from-list", "Summary completion from a list", "reading", "academic", "Sample", "summary_completion", 38, 39, 4, 600, "academic-reading-tasks-pdf"),
    IndexedTask("summary-from-text", "Summary completion from the text", "reading", "academic", "Sample", "summary_completion", 41, 42, 5, 600, "academic-reading-tasks-pdf"),
    IndexedTask("diagram-label", "Diagram label completion", "reading", "academic", "Sample", "diagram_label_completion", 44, 45, 5, 600, "academic-reading-tasks-pdf"),
)


WRITING_TASKS = (
    IndexedTask("task-1a", "Writing Task 1A", "writing", "academic", "Task 1", "visual_information", 3, 3, 1, 1200, "academic-writing-tasks-pdf"),
    IndexedTask("task-1b", "Writing Task 1B", "writing", "academic", "Task 1", "visual_information", 4, 4, 1, 1200, "academic-writing-tasks-pdf"),
    IndexedTask("task-1c", "Writing Task 1C", "writing", "academic", "Task 1", "process_diagram", 5, 5, 1, 1200, "academic-writing-tasks-pdf"),
    IndexedTask("task-2a", "Writing Task 2A", "writing", "academic", "Task 2", "essay", 6, 6, 1, 2400, "academic-writing-tasks-pdf"),
    IndexedTask("task-2b", "Writing Task 2B", "writing", "academic", "Task 2", "essay", 7, 7, 1, 2400, "academic-writing-tasks-pdf"),
)


SPEAKING_TASKS = (
    IndexedTask("part-1", "Speaking Part 1", "speaking", "shared", "1", "introduction_and_interview", 3, 4, 1, 300, "speaking-tasks-pdf", "speaking-part-1-audio"),
    IndexedTask("part-2", "Speaking Part 2", "speaking", "shared", "2", "long_turn", 5, 5, 1, 180, "speaking-tasks-pdf", "speaking-part-2-audio"),
    IndexedTask("part-3", "Speaking Part 3", "speaking", "shared", "3", "two_way_discussion", 6, 7, 1, 300, "speaking-tasks-pdf", "speaking-part-3-audio"),
)


ALL_TASKS = LISTENING_TASKS + READING_TASKS + WRITING_TASKS + SPEAKING_TASKS
