# Cloud Attempt Ledger and Study Coach Design

## Outcome

Turn the current device-only practice history into one private, cross-device
learning record. Every authenticated device reads the same immutable attempts,
while local storage remains an offline fallback. The Progress page uses those
records to show one evidence-backed study diagnosis and one next practice
instead of presenting a separate chat product or a decorative Agent dashboard.

This is the first implementation slice of the approved
`2026-07-22-cloud-ielts-webapp-design.md`. It deliberately does not implement
the full generic sync protocol, mutable draft conflicts, multi-user accounts,
or background Agent orchestration.

## Approaches considered

### Keep device-only history and send it to an AI endpoint

This is the smallest code change, but it preserves the existing split: another
phone cannot see the records, the Skill cannot use the same evidence, and a
browser clear loses the only copy. It is rejected.

### Implement the full multi-entity sync engine now

The approved cloud design includes an outbox, revisions, tombstones, conflict
copies, snapshots, and resync epochs. That is appropriate for drafts,
vocabulary, settings, and deletions, but excessive for immutable practice
attempts. It would delay the first useful cross-device result. It is deferred.

### Add a single-account immutable attempt ledger

This is selected. Attempts are append-only and merge by UUID, so cross-device
sync is a deterministic set union rather than a conflict-resolution problem.
The server owns receipt order. Browser timestamps are display metadata only.

## Stable account boundary

The application remains single-user. Every valid access phrase logs into the
stable account `primary`; short-lived session token hashes are authentication
credentials, not learner identities. All attempts are stored under the stable
account ID, so a new phone, a new browser, or a renewed seven-day session sees
the same history.

This release intentionally merges records from every device that uses the
shared access phrase. Supporting two isolated learners later requires separate
credentials and account IDs; a browser profile ID is not an authorization
boundary.

## Attempt model

The cloud record stores only the data required for progress and coaching:

- immutable `attempt_id`;
- stable `account_id`;
- `practice_id`, optional display title, skill, and marking mode;
- client submission time and server receipt sequence;
- per-question identifiers, optional task types, and correctness;
- correct and total counts.

The first release does not upload PDFs, audio, source passages, answer keys,
private prompts, or model payloads. Existing local records can be imported as
`legacy_device`; new original-bank submissions are `server_marked`; self-owned
answer sheets are `self_marked`.

An attempt UUID is idempotent. Repeating the same normalized record succeeds
without creating a duplicate. Reusing the UUID with different content returns
`409 attempt_id_conflict`; the server never overwrites an attempt.

## Data flow

1. A practice component creates a UUID and saves the compact result locally.
2. It attempts an authenticated same-origin upload. Network failure does not
   remove the local copy.
3. Opening Progress pushes the current local batch, then pulls the cloud ledger
   in server-sequence order.
4. The browser merges by attempt ID and refreshes the local cache.
5. The page summarizes the merged evidence and renders the study-coach section
   between the numeric ledger and recent attempts.

The server-marked practice route persists its own result and returns the
canonical attempt. Client-import endpoints cannot claim `server_marked`.

## Study coach

The first coach is deterministic and evidence constrained. It uses only
server-marked question results to name a weakness. A task type needs at least
two answered items before it can be called a weakness; otherwise the result
says evidence is sparse and recommends a diagnostic.

The report follows the repository Skill contract:

1. conclusion;
2. exact attempt/question evidence;
3. at most three changes;
4. one 15–30 minute next session with a completion condition.

No official score, guaranteed band, or model-invented exercise is shown. The
next practice ID must exist in the current published bank. AI-generated writing
and speaking review and AI vocabulary extraction remain separate specialized
pipelines and can later attach to the same attempt ID.

## Interface

No new top-level navigation item is added. Progress changes from “current
device” to “private cloud record.” A quiet synchronization status appears near
the page heading. The coach is an inline ruled section, not a card stack,
dialog, chat bubble, or Agent status panel.

With no records, the existing empty state offers one diagnostic action. With
records, the coach shows the four compact sections above. The recent-attempt
ledger remains the detailed history.

## API

- `POST /api/v1/attempts/import` accepts at most 25 compact client records.
- `GET /api/v1/attempts?after=<sequence>&limit=<n>` returns private records in
  stable server order.
- `GET /api/v1/progress` returns the cloud summary, evidence-backed diagnosis,
  and next session.
- `POST /api/v1/practice/sets/:setId/submit` accepts an optional client UUID,
  marks on the server, stores a `server_marked` attempt, and returns that UUID.

All endpoints require the existing authenticated session. Mutations require
the exact same origin, use strict schemas and bounded bodies, share the
authenticated rate limiter, and return `Cache-Control: no-store`.

## Failure and privacy behavior

- Offline upload leaves the local record pending and retryable.
- A malformed or conflicted cloud record is isolated; it never deletes a local
  record.
- Cloud reads never fall back to fabricated empty progress. The UI distinguishes
  offline data from a confirmed empty account.
- “Clear local cache” does not delete cloud history. Account-wide deletion stays
  out of this slice because it requires access-phrase reauthentication and a
  separate destructive-flow design.
- API responses never expose answer keys, session tokens, access phrases,
  private source material, or provider keys.

## Verification

- Worker tests cover authentication, origin, limits, idempotency, conflict,
  stable ordering, and cross-session access to one account.
- Client tests cover offline-first save, old local-record import, two-device
  merge, retry, Progress loading/error states, and coach evidence thresholds.
- Existing practice, AI review, vocabulary, authentication, build privacy, and
  responsive tests must remain green.
- Production verification uses two independent browser contexts to confirm
  that one submitted attempt appears on both after login.
