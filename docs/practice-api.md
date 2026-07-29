# Practice and progress API

The cloud application exposes a reusable, deterministic practice contract and
one private, cross-device attempt ledger. D1 stores the published original
question bank, server-only answer keys, authentication state, rate limits, and
compact scored-attempt evidence. It does **not** store official source files,
passages from external materials, private prompts, audio, answer keys in the
ledger, or provider credentials.

## Provenance

`original-reading-pocket-wetlands-v1` is an original Academic Reading mini set authored for this repository and covered by the repository license. Its visible label is `ORIGINAL PRACTICE`, and its internal source class remains `synthetic`. It is not a live test paper, an official IELTS sample, or a source of an official score.

Official IELTS, British Council, IDP, and Cambridge question text and answer keys must not be copied into this migration or any public build. A future private-material importer must keep user-owned source files and derived keys outside Git and outside public deployment artifacts.

## Routes

- `GET /api/v1/practice/sets` returns `PracticeSetListResponse`.
- `GET /api/v1/practice/sets/:setId` returns `PracticeSetResponse` with the passage, prompts, choices, task types, and answer limits.
- `POST /api/v1/practice/sets/:setId/submit` accepts `SubmitPracticeRequest`,
  marks the answers, persists one immutable `server_marked` attempt, and returns
  `PracticeSubmissionResponse` with its canonical `attempt_id`.
- `POST /api/v1/attempts/import` imports at most 25 compact
  `legacy_device`/`self_marked` records with UUID idempotency.
- `GET /api/v1/attempts?after=<sequence>&limit=<n>` returns the authenticated
  account's ledger in server receipt order.
- `GET /api/v1/progress` returns the private summary, recent records, and one
  evidence-constrained study-coach recommendation.

The shared TypeScript contracts are `web/src/shared/practice.ts` and
`web/src/shared/attempts.ts`.

The two GET responses are public-safe and cacheable. They never include answer-key JSON, expected answers, correctness, explanations, or evidence locators. The submit route requires a valid cookie-backed session, an exact same-origin `Origin` header, JSON under 32 KiB, and passes a per-session rate limit. Its response uses `Cache-Control: no-store` and includes a complete result row for every question:

```json
{
  "question_id": "original-reading-pocket-wetlands-v1-q01",
  "is_correct": true,
  "expected_answers": ["B"],
  "explanation": "...",
  "evidence": "..."
}
```

The browser saves a compact local fallback before attempting cloud import.
Opening Progress pushes importable local records, pulls the cloud ledger, and
merges by `attempt_id`; client clocks never choose the winner. Every login made
with the single private access phrase belongs to the stable account `primary`,
so authenticated computers and phones see the same attempts. A repeated UUID
with identical content is an idempotent retry; different content returns
`409 attempt_id_conflict` and is never overwritten.

The Progress page's cache-clear action removes only the current browser cache.
It does not delete cloud history. An account-wide deletion flow is intentionally
separate because it requires access-phrase reauthentication and explicit
destructive confirmation.

The local coaching runtime can optionally read the same compact ledger with
`IELTS_CLOUD_URL` and `IELTS_CLOUD_READ_TOKEN`. The Worker stores only the
token's SHA-256 hash. Missing, invalid, or unavailable cloud configuration
falls back to the append-only local history and reports the evidence source.

## Marking rules

Single-choice answers are compared case-insensitively after trimming. `TRUE / FALSE / NOT GIVEN` also accepts harmless whitespace or hyphen variants. Text completion answers use Unicode normalization, collapsed whitespace, case-insensitive comparison, normalized apostrophes, and ignored terminal sentence punctuation. Omitted questions are included in the result as incorrect so the score denominator always matches the published question count, but they are not treated as evidence of a task-type weakness.

The returned percentage is deterministic practice accuracy only. The study
coach names a task-type weakness only from repeated `server_marked` errors;
legacy and self-marked records remain visible without being promoted to trusted
weakness evidence. Neither the percentage nor the coach output is an IELTS band
score or a guaranteed prediction.
