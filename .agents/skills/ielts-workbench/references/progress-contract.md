# Runtime progress contract

Run read-only commands from the repository root.

## Summary

```text
python -m runtime report --json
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
python -m runtime attempts list --json --limit 20
python -m runtime attempts list --json --limit 20 --skill listening
```

Each usable record should contain `attempt_id`, `exercise_id`, `skill`, `task_type`, `submitted_at`, `duration_seconds`, `answers`, and nullable `objective_score` / coach-review status.

## Interpretation rules

- Cite attempt IDs or dates when making a diagnosis.
- Prefer repeated task-type/error evidence to a single low result.
- Do not combine objective percentages with qualitative Writing/Speaking reviews into one numeric score.
- Empty history: say no attempts are recorded and choose a diagnostic.
- Corrupt/missing fields: exclude the record, state the limitation, and never repair by truncating history.
- Runtime command failure: continue only from conversation-visible evidence and disclose that local progress was not read.

