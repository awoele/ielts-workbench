# Runtime progress contract

Run read-only commands from the repository root.

## Summary

```text
.\runtime.ps1 report -Json
```

Expected top-level fields:

- `schema_version`: `progress.v1`
- `attempt_count`: non-negative integer
- `last_attempt_at`: ISO timestamp or null
- `weakest`: evidence-backed object or null
- `by_skill`: Listening, Reading, Writing, and Speaking rows

Objective accuracy is meaningful only for exercises with a trusted deterministic key. A null accuracy is not zero and is not a weakness.

## Recent evidence

```text
.\runtime.ps1 attempts list -Json -Limit 20
.\runtime.ps1 attempts list -Json -Limit 20 -Skill listening
```

Each usable record should contain `attempt_id`, `exercise_id`, `skill`, `task_type`, `submitted_at`, `duration_seconds`, `answers`, and nullable `objective_score` / coach-review status.

Inspect stderr as well as stdout. If either read-only command emits JSON with warning code `history_records_skipped`, treat the report/list as incomplete: cite the skipped-record count, do not turn absence into a strength or weakness, and recommend repairing the source through a verified backup rather than editing/truncating the JSONL in place.

## Interpretation rules

- Cite attempt IDs or dates when making a diagnosis.
- Prefer repeated task-type/error evidence to a single low result.
- Do not combine objective percentages with qualitative Writing/Speaking reviews into one numeric score.
- Empty history: say no attempts are recorded and choose a diagnostic.
- Corrupt/missing fields: heed `history_records_skipped`, exclude the record, state the limitation, and never repair by truncating history.
- Runtime command failure: continue only from conversation-visible evidence and disclose that local progress was not read.
