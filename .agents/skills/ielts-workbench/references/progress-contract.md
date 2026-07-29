# Runtime progress contract

Run read-only commands from the repository root.

## Evidence source

The commands remain local by default. To read the same private cloud ledger as
the website, set both environment values before running them:

```text
IELTS_CLOUD_URL=https://your-private-site.example
IELTS_CLOUD_READ_TOKEN=<private read-only token>
```

`IELTS_CLOUD_URL` may be the HTTPS site origin or its exact
`/api/v1/attempts` endpoint. Plain HTTP is rejected except for loopback test
servers (`localhost`, `127.0.0.1`, or `::1`). The bearer token is sent only to
that configured endpoint, redirects are rejected, responses are size-limited,
requests have a short timeout, and the token is never printed.

When cloud evidence is used, `report -Json` adds
`evidence_source: "cloud"` and `cloud_sync_sequence`; the existing
`progress.v1` fields do not change. `attempts list -Json` remains an array and
reports its source as a small JSON evidence object on stderr.

Missing configuration, authentication errors, timeouts, network errors, or an
invalid cloud schema never destroy or rewrite history. The command reads the
local append-only file instead, reports `evidence_source: "local"`, and emits a
sanitized warning such as `cloud_timeout`, `cloud_schema_invalid`, or
`cloud_configuration_incomplete`. Treat the fallback result as device-local and
state that cross-device evidence could not be confirmed.

The cloud reader is capped at the newest 1,000 records. If it emits
`cloud_records_truncated`, treat the report as incomplete: use visible positive
evidence cautiously and do not infer a strength or absence of weakness from
records outside the bounded window.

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

Cloud records intentionally contain no learner answers, learner-authored notes,
private prompt text, start time, or duration. Their mapped `attempt-record.v1`
representation therefore has empty `answers`, uses `submitted_at` as the
neutral start time, and reports zero duration. The runtime maps every arbitrary
cloud attempt ID to a stable UUID and keeps the original ID in the neutral
`learner_notes` trace field. Mixed exercises retain each question's task type
for progress aggregation. Only `server_marked` cloud records become objective
evidence. `legacy_device` and `self_marked` records remain visible attempt
history but must not support an objective weakness claim. Questions left
unanswered stay in the practice-score denominator but have no task-type
evidence, so omission alone must not be diagnosed as a stable weakness.

Inspect stderr as well as stdout. Metadata is one JSON document; it uses
`warning` for one warning or `warnings` for multiple warnings. If either
read-only command emits warning code `history_records_skipped`, treat the
report/list as incomplete: cite the skipped-record count, do not turn absence
into a strength or weakness, and recommend repairing the source through a
verified backup rather than editing/truncating the JSONL in place.

## Interpretation rules

- Cite attempt IDs or dates when making a diagnosis.
- Prefer repeated task-type/error evidence to a single low result.
- Do not combine objective percentages with qualitative Writing/Speaking reviews into one numeric score.
- Empty history: say no attempts are recorded and choose a diagnostic.
- Corrupt/missing fields: heed `history_records_skipped`, exclude the record, state the limitation, and never repair by truncating history.
- Runtime command failure: continue only from conversation-visible evidence and disclose that local progress was not read.
