# Original practice API

The cloud application exposes a reusable, deterministic practice contract while keeping study history device-local. D1 stores only the published original question bank, server-only answer keys, authentication state, and a short-lived per-session submission counter. It does **not** store learner profiles, drafts, attempts, scores, mistakes, or history.

## Provenance

`original-reading-pocket-wetlands-v1` is an original Academic Reading mini set authored for this repository and covered by the repository license. Its visible label is `ORIGINAL PRACTICE`, and its internal source class remains `synthetic`. It is not a live test paper, an official IELTS sample, or a source of an official score.

Official IELTS, British Council, IDP, and Cambridge question text and answer keys must not be copied into this migration or any public build. A future private-material importer must keep user-owned source files and derived keys outside Git and outside public deployment artifacts.

## Routes

- `GET /api/v1/practice/sets` returns `PracticeSetListResponse`.
- `GET /api/v1/practice/sets/:setId` returns `PracticeSetResponse` with the passage, prompts, choices, task types, and answer limits.
- `POST /api/v1/practice/sets/:setId/submit` accepts `SubmitPracticeRequest` and returns `PracticeSubmissionResponse`.

The shared TypeScript contract is `web/src/shared/practice.ts`.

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

The browser may save the returned submission, draft answers, mistakes, and history in IndexedDB. Because that store is local to one browser profile, two computers using the same access phrase intentionally keep separate records and do not overwrite or synchronize one another.

## Marking rules

Single-choice answers are compared case-insensitively after trimming. `TRUE / FALSE / NOT GIVEN` also accepts harmless whitespace or hyphen variants. Text completion answers use Unicode normalization, collapsed whitespace, case-insensitive comparison, normalized apostrophes, and ignored terminal sentence punctuation. Omitted questions are included in the result as incorrect so the score denominator always matches the published question count.

The returned percentage is deterministic practice accuracy only. It is not an IELTS band score or a guaranteed prediction.
