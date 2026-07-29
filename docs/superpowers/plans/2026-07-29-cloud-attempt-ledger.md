# Cloud Attempt Ledger and Study Coach Implementation Plan

> **For agentic workers:** implement this plan task-by-task with a fresh review
> at each task boundary. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist compact IELTS practice attempts in D1, merge them across
authenticated devices, and render one evidence-backed study-coach report on
the existing Progress page.

**Architecture:** Add a stable single-account owner to sessions and an
append-only attempt ledger keyed by UUID. New bank submissions are marked and
persisted by the Worker; legacy/self-marked browser records are imported through
a restricted endpoint. Progress pushes local records, pulls the cloud ledger,
merges by ID, and renders deterministic coaching from trusted evidence.

**Tech Stack:** TypeScript 5.9, React 19, Zod 4, Hono 4, Cloudflare Workers,
D1, Vitest, Testing Library, Playwright.

## Global Constraints

- Preserve the current single-user access-phrase authentication and same-origin
  deployment.
- Never use a rotating session token hash as learner ownership.
- Never upload or return official PDFs, audio, passages, answer keys, private
  prompts, API keys, or access phrases.
- Objective weakness claims require deterministic evidence; sparse evidence is
  not a weakness.
- Keep local storage as an offline fallback and import path.
- Do not add a top-level navigation item, chat UI, Agent status UI, or a
  fabricated IELTS band.
- Follow TDD; do not stage unrelated files.

---

### Task 1: Define the stable cloud attempt contract and migration

**Files:**

- Create: `web/src/shared/attempts.ts`
- Create: `web/migrations/0005_cloud_attempt_history.sql`
- Modify: `web/src/worker/db/session-repository.ts`
- Test: `web/tests/worker/attempts.test.ts`

**Interfaces:**

- Produces `AttemptRecord`, `AttemptImportRequestSchema`,
  `AttemptListResponse`, `ProgressResponse`, and a stable `accountId` on
  `SessionRecord`.
- The only current account ID is the literal `primary`.

- [ ] Write a failing Worker test that logs in twice, proves both sessions
  resolve to `accountId: "primary"`, and proves the migration contains
  `learner_attempts`.
- [ ] Add `account_id TEXT NOT NULL DEFAULT 'primary'` to `sessions`.
- [ ] Create `learner_attempts` with composite primary key
  `(account_id, attempt_id)`, monotonic `server_sequence`, compact
  `question_results_json`, counts, marking mode, content hash, client
  `submitted_at`, and server `received_at`.
- [ ] Define strict Zod schemas: IDs are nonblank and at most 256 characters;
  one batch contains at most 25 records; counts are nonnegative and consistent;
  client imports allow only `legacy_device | self_marked`.
- [ ] Run `npm --prefix web run test:worker -- attempts`; expected: the schema
  and session ownership tests pass.

### Task 2: Implement idempotent attempt persistence and private API routes

**Files:**

- Create: `web/src/worker/db/attempt-repository.ts`
- Create: `web/src/worker/routes/attempts.ts`
- Modify: `web/src/worker/index.ts`
- Modify: `web/src/client/api/client.ts`
- Test: `web/tests/worker/attempts.test.ts`

**Interfaces:**

- Produces `AttemptRepository.importBatch(accountId, records)`,
  `AttemptRepository.list(accountId, after, limit)`, `attemptApi.import()`,
  and `attemptApi.list()`.

- [ ] Write failing tests for unauthenticated reads/writes, cross-origin import,
  `no-store`, unknown fields, batch limits, same-content retry, different-content
  `409 attempt_id_conflict`, and server-sequence pagination.
- [ ] Canonicalize each compact record, hash it with SHA-256, and insert with a
  server-controlled sequence. A matching existing hash is a successful retry;
  a different hash for the same account and attempt ID throws a stable conflict.
- [ ] Add `POST /api/v1/attempts/import` with a 128 KiB limit and authenticated
  rate limit, plus `GET /api/v1/attempts` with bounded integer query parsing.
- [ ] Register the route and add the typed same-origin client methods.
- [ ] Run `npm --prefix web run test:worker -- attempts`; expected: all private
  API, idempotency, and ordering cases pass.

### Task 3: Persist trusted bank submissions

**Files:**

- Modify: `web/src/shared/practice.ts`
- Modify: `web/src/worker/routes/practice.ts`
- Modify: `web/src/client/pages/PracticePage.tsx`
- Modify: `web/tests/worker/practice.test.ts`
- Modify: `web/tests/client/practice-page.test.tsx`

**Interfaces:**

- `SubmitPracticeRequest` accepts optional `attempt_id`.
- `PracticeSubmissionResponse` returns canonical `attempt_id`.
- The Worker, not the browser, stores `server_marked` correctness and task types.

- [ ] Write a failing route test that submits a client UUID, verifies one D1
  row, retries the request, and still finds one row.
- [ ] Extend the request/response contract without breaking callers that omit
  the UUID.
- [ ] Generate a UUID when absent, convert the marked response into a compact
  trusted record, and persist it before responding.
- [ ] Generate the UUID in the browser before submission, save the returned
  canonical record locally, and keep the existing storage warning behavior.
- [ ] Run focused Worker and client practice tests; expected: marking behavior
  is unchanged and persistence is idempotent.

### Task 4: Add offline-first legacy/self-marked synchronization

**Files:**

- Create: `web/src/client/practice/attempt-sync.ts`
- Modify: `web/src/client/practice/device-records.ts`
- Modify: `web/src/client/components/OwnMaterialAnswerSheet.tsx`
- Modify: `web/src/client/pages/PracticePage.tsx`
- Test: `web/tests/client/attempt-sync.test.ts`
- Modify: `web/tests/client/device-records.test.ts`
- Modify: `web/tests/client/own-material-answer-sheet.test.tsx`

**Interfaces:**

- Produces `syncAttemptRecords(localRecords, api)` and
  `DevicePracticeRecordStore.replaceAll(records)`.
- Local save always happens before cloud upload; cloud failure remains pending.

- [ ] Write failing tests for deduplicated union, intentionally skewed device
  clocks, import retry, offline failure, and cloud records refreshing the local
  cache.
- [ ] Add a non-destructive `replaceAll` that validates, sorts, deduplicates,
  and enforces the existing 200-record local limit.
- [ ] Convert legacy records into compact import records without claiming
  server-marked provenance.
- [ ] After local save, attempt best-effort import for self-owned/external
  answer sheets; do not block showing the score.
- [ ] Run the focused client tests; expected: offline use still works and a
  later sync produces one merged record per attempt ID.

### Task 5: Build cloud progress and deterministic coaching

**Files:**

- Create: `web/src/worker/progress/analyze.ts`
- Modify: `web/src/worker/routes/attempts.ts`
- Modify: `web/src/client/api/client.ts`
- Modify: `web/src/client/pages/ProgressPage.tsx`
- Modify: `web/src/client/styles/progress.css`
- Test: `web/tests/worker/attempts.test.ts`
- Modify: `web/tests/client/progress-page.test.tsx`

**Interfaces:**

- Produces `GET /api/v1/progress` and `attemptApi.progress()`.
- `ProgressResponse` has summary, recent attempts, sync sequence, and
  `coach: { conclusion, evidence, priorities, next_session }`.

- [ ] Write failing analysis tests: no attempts recommends a diagnostic; one
  error stays “evidence sparse”; two server-marked errors of one task type name
  that weakness; self/legacy records never invent a task weakness.
- [ ] Aggregate totals and task-type evidence from immutable records. Select a
  next published practice set from the real bank; never accept a model-created
  ID.
- [ ] On Progress mount, push local records, pull cloud progress, merge the
  result into local storage, and distinguish loading, offline fallback, and
  confirmed cloud state.
- [ ] Replace “current device only” copy with private-cloud wording. Insert one
  ruled “学习教练” section between summary and recent history, using the four
  Skill-contract sections and at most three priorities.
- [ ] Keep the existing local-clear action but label it as cache-only; it must
  not imply cloud deletion.
- [ ] Run focused Worker and Progress tests; expected: UI and analysis obey all
  evidence thresholds and failure states.

### Task 6: Connect the local Skill to the same read-only evidence

**Files:**

- Create: `runtime/cloud_context.py`
- Modify: `runtime.ps1`
- Modify: `runtime/reports.py`
- Modify: `runtime/attempts.py`
- Modify: `.agents/skills/ielts-workbench/references/progress-contract.md`
- Test: `tests/runtime/test_cloud_context.py`

**Interfaces:**

- Optional environment values `IELTS_CLOUD_URL` and
  `IELTS_CLOUD_READ_TOKEN` enable cloud reads.
- Existing `runtime.ps1 report -Json` and `attempts list -Json` commands do not
  change; without configuration or on network failure they use the local
  append-only history.

- [ ] Write failing tests for authenticated cloud context, schema validation,
  timeout, malformed response, and reliable local fallback.
- [ ] Add a read-only bearer-token path to the Progress/context endpoint. Store
  only the token hash as a Worker secret and never return or log the token.
- [ ] Implement bounded HTTPS reads and map the cloud record into the existing
  `progress.v1` / `attempt-record.v1` runtime contracts.
- [ ] Document the evidence source and fallback warning in the Skill reference.
- [ ] Run the focused Python runtime tests; expected: commands remain backward
  compatible and report whether evidence came from cloud or local.

### Task 7: Regression, browser proof, and deployment

**Files:**

- Modify: `docs/practice-api.md`
- Modify: `README.md`
- Modify only if required by deployment: `web/.openai/hosting.json`

- [ ] Update documentation to remove the obsolete “device only” statement and
  describe cloud ledger, local fallback, evidence limits, and cache-only clear.
- [ ] Run `npm --prefix web run typecheck`, `npm --prefix web test`,
  `npm --prefix web run build:sites`, and the repository Python test suite.
- [ ] Verify the local site at desktop and 390 px: submit, Progress sync,
  offline fallback, coach output, and no horizontal overflow.
- [ ] Push the exact verified commit to GitHub.
- [ ] Save and deploy a Sites version from that exact commit.
- [ ] In two independent authenticated browser contexts, submit on one and
  confirm the record and coach update on the other.
