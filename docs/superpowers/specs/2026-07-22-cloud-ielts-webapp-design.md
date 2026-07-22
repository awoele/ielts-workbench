# Cloud IELTS Web App Design

## Outcome

Turn the verified local IELTS Workbench into a polished public-internet web application that opens from one HTTPS URL on desktop and mobile. The product keeps the current four-skill practice, official-sample routing, timed answer sheets, attempt history, progress evidence, and safety boundaries, then adds a protected cloud account, cross-device sync, and in-site AI feedback for Writing and Speaking.

The user-facing entry point will be one unique-origin Cloudflare Worker site that serves both static assets and authenticated API routes. GitHub stores the reusable application source and original project assets and triggers deployment; Cloudflare Workers and D1 provide delivery, authentication, and persistence. The learner never needs a local Python process, a running PC, or a shared LAN.

## Fixed decisions

- Use one responsive product rather than separate desktop and mobile apps.
- Deploy the static frontend and API together through Cloudflare Workers Static Assets on one unique origin. A GitHub push validates and deploys the site automatically.
- Publish the reusable source repository publicly so the code remains copyable. The repository is safe to expose only because official files, learner data, credentials, generated private banks, and AI payloads remain excluded and are audited before every push.
- Protect all learner data and AI endpoints with a single-user login. The static shell may be public; attempts, progress, transcripts, and reviews are private.
- Store attempts, settings, vocabulary, review results, and sync metadata in Cloudflare D1.
- Keep the OpenAI API key and the login verifier only in Cloudflare Secrets. Never expose either value to JavaScript, Git, Actions logs, or D1.
- Use the OpenAI Responses API for structured Writing/Speaking feedback and an OpenAI transcription model for recorded Speaking responses.
- Treat AI output as practice feedback, never an official IELTS result or guaranteed band.
- Commit original code, synthetic fixtures, indexes, icons, and project-owned media to GitHub.
- Do not commit or republish IELTS PDFs, MP3s, extracted question text, or trusted answer material. Load official samples from their fixed IELTS.org URLs and preserve source attribution.
- Keep the existing local app operational. The cloud product is an additional delivery target, not a destructive replacement.
- Default to the free GitHub and Cloudflare tiers. Add model rate limits and an application-side monthly budget guard; OpenAI usage is the only expected recurring personal cost.

## Considered approaches

### GitHub Pages only

This matches the TrendRadar delivery pattern and gives an immediate URL, but it cannot safely hold model secrets, authenticate private records, run transcription, or synchronize progress. It is insufficient for the confirmed full feature set.

### Paid Python host plus PostgreSQL

This reuses more of the local Python server, but it introduces a continuously billed server, operational sleep/uptime concerns, and a second managed database. It is simpler internally but worse for a one-learner product that should stay near zero hosting cost.

### GitHub-backed Cloudflare Worker plus D1

This is the selected approach. GitHub remains the source and push-to-deploy control plane, while one Worker origin serves the directly openable frontend and server-only capabilities; D1 persists data without a continuously running server. Unlike a project path on `awoele.github.io`, the Worker origin is not shared with unrelated projects, so its service worker, storage, and session cookie have an isolated security boundary. The architecture requires a TypeScript cloud adapter but provides the best cost, security, and mobile availability profile.

## Experience architecture

### Public application shell

`https://<ielts-workbench>.<account>.workers.dev/` serves versioned HTML, CSS, JavaScript, the web manifest, icons, synthetic fixtures, and non-copyrighted source metadata. A service worker scoped to this unique origin caches the application shell for fast repeat launches. The shell contains no learner history, model key, password verifier, or official copyrighted asset.

### Authenticated API

The frontend calls same-origin `/api/v1` routes. Login exchanges the learner's access phrase for a high-entropy opaque session token delivered only in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie. JavaScript and IndexedDB never receive the token. D1 stores only a hash of each session token, its expiry, and revocation state. Production API routes reject cross-origin browser requests and validate `Origin` on every mutation; an explicit localhost mode is enabled only in development.

The first release is deliberately single-user. It does not add registration, password reset email, social login, collaboration, or public profiles.

### Cross-device data

The browser assigns every local object a UUID and writes mutations optimistically to an IndexedDB outbox. Each device keeps a server-issued sync epoch and last acknowledged monotonic cursor; wall-clock timestamps are display metadata and never decide conflicts. `POST /api/v1/sync/push` accepts both values plus a batch of UUID, entity type, operation, base revision, and payload. `GET /api/v1/sync/pull?after=<cursor>&epoch=<epoch>` returns ordered changes, deletion events, and the next cursor.

Submitted attempts are immutable and use their UUID as an idempotency key. Mutable drafts, vocabulary, individual favorites, and individual scalar settings use integer server revisions. A matching base revision applies normally; a stale base never overwrites unseen work. For drafts and vocabulary the server creates a conflict copy and returns both revisions for explicit resolution. For a favorite or scalar setting, the server rejects the stale mutation and returns the current value and revision; the client may explicitly reapply the learner's choice against that revision. Server receipt order assigns change sequences but never overrides the base-revision rule, making results deterministic across skewed device clocks. Every push returns a per-item outcome; failed or conflicted items remain in the outbox while successful items advance normally.

Deletion events remain in the incremental change log for at least 90 days, while a minimal deleted-object-key ledger is retained for the life of the account and rejects any later update or recreation of that key. If a device's epoch is obsolete or its acknowledged cursor predates the retained change-log floor, pull and push return `full_resync_required`; the device must fetch the current snapshot, epoch, and cursor before it may push again. Snapshot reconciliation preserves the unsynced outbox, rebases safe local creations, and surfaces stale mutations as conflicts instead of silently dropping them. This combination prevents a long-offline device from resurrecting deleted data without keeping deleted learner payloads.

## Product modules

### Today

The home screen shows one evidence-backed next practice, current streak, recent work, and the smallest useful progress summary. It does not present a dense analytics dashboard. With no history, it recommends a diagnostic and does not invent a weakness.

### Practice library

Filters cover Academic skill, part, task type, source class, completion state, and favorites. Every item exposes provenance: `official_sample`, `user_owned` when later supported, or `synthetic`. Official samples are described as official practice materials, not recent live-test papers.

### Practice workspace

The workspace combines a document/media area with an answer sheet and timer. Desktop keeps both visible; mobile switches them through persistent document and answer tabs while preserving position, audio time, answers, and timer state. Leaving the page never silently submits work.

Official resources are loaded from their publisher URL. When the publisher allows inline rendering, the app embeds the PDF or audio beside the answer sheet. If browser policy, framing headers, or CORS prevents that presentation, the same control opens the exact official asset in a new tab and preserves the answer-sheet session; the app never substitutes a mirror.

### Review

Listening and Reading use deterministic marking only when a trusted answer key is present in a private learner-supplied source or an original synthetic fixture. The current IELTS.org sample pack contains task documents and blank answer sheets, not a committed trusted answer key, so those official exercises are explicitly self-review. Review rows show the learner answer, trusted answer only when provenance permits it, evidence locator, learner-selected error category, and a next-repetition action. The product never asks an AI model to invent an official answer.

### Private prompt and evidence input

An official URL and page number prove provenance but do not give the AI enough task content to assess Task Response or Task Achievement. For Writing and prompt-dependent Speaking feedback, the review form therefore requires a private prompt input: the learner pastes the prompt or uploads a screenshot/file they lawfully opened from the official source. That payload travels through the authenticated Worker to the model, is excluded from GitHub and logs, and is discarded by the application after the review request. D1 stores only the source locator, a prompt fingerprint, consent timestamp, and resulting feedback unless the learner later opts into a separate private-material feature.

If no prompt is supplied, the app may review language, organization, fluency evidence, vocabulary, and grammar, but it must mark Task Response/Achievement and other prompt-dependent claims as provisional or not assessed. A source locator alone can never unlock a numeric practice range.

### Writing AI feedback

Writing submission requires the private task prompt input for a complete review; the official source locator accompanies it as provenance but cannot replace it. The Worker sends a bounded evidence packet to the Responses API and requires structured JSON for Task Achievement/Response, Coherence and Cohesion, Lexical Resource, and Grammatical Range and Accuracy. The response contains evidence quotes from the learner's own text, prioritized changes, compact before/after examples, and one next writing exercise.

The interface may show a practice band range only when all required prompt and response evidence exists. It must label the range as AI practice feedback, show uncertainty, and never present it as an official IELTS score.

### Speaking recording and AI feedback

The browser records a response with an explicit start/stop control and a visible maximum duration. Audio is uploaded directly to the Worker over HTTPS, forwarded to the transcription endpoint, and discarded after the request completes. Raw audio is not written to D1, GitHub, logs, analytics, or object storage. D1 stores the transcript, timing metadata, learner notes, structured feedback, and model/version provenance.

Transcript and timing evidence support fluency, vocabulary, grammar, and content coaching. Pronunciation claims require audio-capable evidence; if the selected processing path cannot support a criterion, the result says it was not assessed.

Private prompts and recordings still pass through Cloudflare and OpenAI while a review is processed. “Discarded” means the application does not deliberately persist them after the request; it does not override provider processing or retention terms. The privacy page must disclose those processors and the active provider configuration before the learner submits either payload.

### Progress and vocabulary

Progress separates deterministic objective accuracy from AI-reviewed work. It never averages them into a single fabricated score. Vocabulary cards are created from actual attempt errors or accepted learner selections and support active-recall status, source attempt, example, and next review date.

## Visual system: quiet assessment studio

The visual direction is minimalist, premium, and editorial rather than a generic SaaS dashboard. It should feel like a contemporary assessment studio: calm enough for long reading sessions, precise enough for timed work, and distinctive without decorative noise.

The recurring visual signature is a folio number, one ultramarine rule, and a generous paper-like reading field. Navigation, exercise numbers, time, and evidence locators align to the same quiet baseline grid. Icons are sparse, geometric, and always paired with a text label where meaning could be ambiguous; emoji and stock illustrations are excluded.

### Color

- `paper`: warm ivory `#F6F3EC` for the main canvas;
- `surface`: soft white `#FFFDF8` for sheets and dialogs;
- `ink`: near-black blue `#17202A` for primary text;
- `muted`: slate `#68717A` for metadata;
- `line`: warm gray `#D9D4CA` for hairline structure;
- `accent`: restrained ultramarine `#3157D5` for primary actions and focus;
- `signal`: muted vermilion `#B34B3F` only for time pressure and errors;
- success uses a desaturated green and never relies on color alone.

The product avoids gradients, neon, glassmorphism, oversized cards, and decorative dashboard charts.

### Typography

Use a system-first stack to avoid remote font tracking and loading delay. Display headings use a restrained serif stack (`Songti SC`, `STSong`, `Georgia`, serif) for an editorial voice. Interface text and answer fields use a clean sans stack (`Inter` when self-hosted, `Segoe UI`, `PingFang SC`, sans-serif). English prompts and learner writing keep generous line height and predictable measure.

### Layout and rhythm

- Desktop: a narrow navigation rail, a flexible document stage, and a 360–420 px answer/review panel.
- Tablet: document stage plus collapsible answer drawer.
- Mobile: one-column flow, bottom navigation, document/answer tabs, and a compact sticky session bar.
- Use an 8 px spacing system, large page margins, hairline dividers, and no more than three elevation levels.
- Cards appear only for independently actionable objects; related metadata uses typography and rules instead of nested containers.

### Interaction

Motion is functional and under 220 ms. Timer warnings, save state, sync state, and AI processing are visible but quiet. Skeletons preserve final layout. Every destructive action requires confirmation, every network action has retry, and keyboard focus is always visible. Reduced-motion, touch targets of at least 44 px, WCAG AA contrast, and semantic landmarks are release criteria.

### Screen composition

- Today opens with date, one recommended session, and a restrained evidence line; progress reads like a study ledger, not a set of marketing metrics.
- The library is an editorial index with strong skill labels, provenance, duration, and completion state separated by hairlines rather than a wall of floating cards.
- The practice workspace treats the official document or audio as the primary sheet and the answer area as a precise side annotation panel. Timer and save state stay visible without becoming a banner.
- Review uses a criterion ledger: learner evidence on the left, the judgment and next action on the right, with color reserved for uncertainty, error, and confirmed completion.
- On mobile, the same hierarchy becomes one column with persistent document/answer switching and bottom navigation; type scale, whitespace, and evidence labels remain intact rather than being replaced by a simplified mobile theme.

## API surface

- `POST /api/v1/auth/login` — exchange access phrase for session token.
- `GET /api/v1/auth/session` — report authenticated state and expiry without exposing the opaque token.
- `POST /api/v1/auth/logout` — revoke the current session.
- `GET /api/v1/catalog` — return public-safe exercise metadata and official source locators.
- `GET /api/v1/attempts` — list versioned private attempts.
- `POST /api/v1/attempts` — idempotently save an attempt.
- `GET/PUT/DELETE /api/v1/drafts/:id` — read, revise, or tombstone a practice draft with a base revision.
- `GET /api/v1/progress` — build evidence-based progress rows.
- `GET/POST/PUT/DELETE /api/v1/vocabulary` — manage revisioned active-recall cards.
- `GET/PUT /api/v1/favorites/:exerciseId` — read or revise one favorite state.
- `GET/PUT /api/v1/settings` — read or revise versioned learner settings.
- `POST /api/v1/sync/push` — apply a bounded batch for the current sync epoch and acknowledged cursor, or require a full resync before accepting it.
- `GET /api/v1/sync/pull?after=<cursor>&epoch=<epoch>` — return ordered changes and the next cursor, or require a full resync when the cursor is too old.
- `GET /api/v1/sync/snapshot` — return the current private state, current epoch, and cursor after an authenticated full-resync request.
- `POST /api/v1/reviews/writing` — create a structured Writing review from learner text plus an ephemeral private prompt input.
- `POST /api/v1/reviews/speaking` — transcribe and review a bounded recording plus optional ephemeral prompt input.
- `GET /api/v1/reviews/:id` — retrieve a stored private review.
- `GET /api/v1/account/export` — export all learner-owned records in a versioned JSON archive.
- `DELETE /api/v1/account/data` — delete learner records after access-phrase reauthentication and explicit confirmation.
- `GET /api/v1/health` — return version and dependency health without secrets.

All mutable endpoints validate schema versions, enforce body limits, rate-limit by session, and return stable machine-readable errors.

## D1 data model

- `sessions`: token hash, created, expires, revoked, last used;
- `login_attempts`: privacy-preserving actor hash, failure window/count, and temporary block expiry;
- `attempts`: immutable UUID, exercise/source identifiers, skill/task type, answers JSON, timing, notes, server sequence, timestamps;
- `drafts`: UUID, exercise ID, answer state, timer/media state, server revision, conflict parent, timestamps;
- `objective_scores`: attempt UUID, trusted-key version, item results and aggregate;
- `ai_reviews`: review UUID, attempt UUID, source locator, private-prompt fingerprint and consent timestamp, criterion evidence JSON, model, review-prompt version, usage, status, timestamps;
- `vocabulary`: UUID, term, meaning, collocation, example, source attempt, recall state, next review, revision;
- `favorites`: exercise ID, state, independent revision;
- `settings`: one scalar key/value per row with an independent revision;
- `changes`: monotonic sequence, entity type/UUID, operation, revision, server timestamp;
- `sync_meta`: current epoch, next sequence, retained change-log floor;
- `tombstones`: minimal entity type/UUID, deletion revision, and change sequence retained for the account lifetime;
- `usage_ledger`: request type, model, token/audio usage, estimated cost, day and month bucket.

Indexes cover timestamps, skill/task filters, idempotency keys, and review ownership. The single-user design still uses ownership columns so a future migration does not require rewriting every table.

## Model and cost controls

- Default Writing/Speaking feedback uses the quality profile; lightweight routing, summaries, and vocabulary extraction use the economy profile.
- Pin model aliases and record the resolved model plus prompt version with every review.
- Bound prompt size, output schema, audio duration, retry count, and concurrent reviews.
- Check a server-side monthly budget before each model request. The initial hard guard is USD 5; crossing it disables new AI calls without affecting saved practice.
- Configure the provider-side OpenAI project budget as a second guard. The in-app estimate is a safety control, not a billing guarantee, because provider pricing and token accounting can change.
- Show estimated usage in settings, but never expose provider credentials or raw server logs.
- AI failure saves the attempt first, marks the review retryable, and never loses learner text.

## Resource policy and performance

GitHub contains only reusable/public-safe resources. The official source catalog stores URL, media type, role, byte count, SHA-256, and attribution. The production frontend opens or streams the unchanged IELTS.org resource and never presents a GitHub mirror.

The service worker precaches the application shell and original project assets. Runtime data uses IndexedDB with stale-while-revalidate synchronization. Official cross-origin resources rely on the publisher CDN and normal browser caching; the app does not claim offline availability for a resource it cannot lawfully or technically cache.

## Security and privacy

- Production is same-origin and rejects cross-origin browser requests; local development uses an explicit origin allowlist and never a wildcard on authenticated routes.
- Strict Content Security Policy with no third-party analytics, ad scripts, remote fonts, or inline executable script.
- Opaque revocable sessions, hashed at rest; rate limits and escalating login delay.
- Secrets only in Cloudflare's secret store.
- No learner answer, transcript, audio, access phrase, token, or model key in GitHub Actions output.
- Structured logging uses request IDs and redacted error classes, never request bodies.
- Export and delete endpoints are included before production data is created.
- The privacy page clearly names GitHub, Cloudflare, IELTS.org, and OpenAI data flows.

## Failure handling

- Offline: continue an active session locally and queue sync; clearly mark unsynced state.
- Duplicate retry: return the existing idempotent result.
- Official resource unavailable: keep the exercise metadata, mark the resource unavailable, and never substitute an unverified mirror.
- D1 unavailable: keep the local outbox and avoid destructive conflict resolution.
- OpenAI unavailable or over budget: preserve the attempt and offer a later retry without invented feedback.
- Transcription failure: retain no audio server-side; keep the local recording only until the learner retries or discards it.
- Deployment mismatch: frontend and API advertise compatible schema versions and block unsafe writes on mismatch.

## Deployment

The repository remains the source of truth. A push to the protected default branch starts one GitHub Actions release workflow: it validates tests, builds the static frontend into the Worker asset bundle, applies backward-compatible forward-only D1 migrations, deploys the static assets and API together, then verifies public reachability and that private routes reject unauthenticated requests. The production environment accepts deployments only from that branch and reads a narrowly scoped Cloudflare deployment credential from GitHub Actions secrets, so normal verified pushes do not require a second manual publish step. OpenAI and access-phrase secrets are entered directly into Cloudflare and are not copied into GitHub.

Authenticated automation runs against an isolated preview Worker and temporary D1 database using an ephemeral verifier created inside that workflow and destroyed with the preview. Production smoke checks never need the learner's access phrase and never introduce a test-only bypass into production.

The initial production URL is the unique `https://<ielts-workbench>.<account>.workers.dev/` origin. It is the only user-facing entry point and serves both the application and `/api/v1`; no second API hostname or GitHub Pages runtime is involved. A custom domain is optional and not required for launch.

## Validation

- Preserve and rerun the local Python suite and existing source-integrity checks.
- Add TypeScript unit tests for marking, sync reconciliation, cost estimation, and state machines.
- Add authenticated Worker contract tests against an isolated preview Worker and temporary D1 database with an ephemeral test verifier.
- Verify authentication, same-origin enforcement, CSP, body limits, redaction, idempotency, budget denial, and secret absence.
- Prove the session cookie is unavailable to JavaScript and that requests from unrelated origins, including sibling GitHub Pages projects, cannot read or mutate private state.
- Reconcile two simulated devices with deliberately skewed clocks; confirm a stale draft creates a recoverable conflict copy, a stale favorite/setting is rejected for explicit reapply, a permanent minimal tombstone blocks recreation, an over-age cursor forces snapshot resync before push, and an immutable attempt retry remains idempotent.
- Use synthetic fixtures for automated browser tests; never upload official files in CI artifacts.
- Revalidate official URLs, media headers, byte counts, and SHA-256 during a protected release check without retaining the downloaded files as an artifact. Block a catalog release on drift.
- Exercise desktop, tablet, and 390 px mobile layouts with the same feature set and no horizontal overflow.
- Test mobile recording permission, cancellation, upload failure, transcription retry, and raw-audio deletion.
- Smoke-test the real Worker site and its same-origin authenticated API after deployment.
- Verify repository history contains no official PDF/MP3, learner data, access phrase, Cloudflare credential, or OpenAI key.

## Delivery milestones

### Milestone 1: cloud foundation and premium responsive shell

Create the Cloudflare Worker static application shell, visual tokens/components, same-origin API skeleton, single-user auth, D1 migrations, catalog adapter, CI checks, and preview deployment. The existing practice catalog must render well on desktop and mobile.

### Milestone 2: synchronized practice loop

Deliver timed practice, answer persistence, deterministic marking, IndexedDB outbox, cross-device attempts, progress, favorites, and vocabulary.

### Milestone 3: AI Writing and Speaking

Deliver structured Writing feedback, mobile recording, transcription, Speaking feedback, review history, usage ledger, and the USD 5 server-side budget guard.

### Milestone 4: production hardening and launch

Complete accessibility, security, privacy/export/delete flows, browser/device QA, official-source routing, deployment smoke tests, documentation, and the final public URL.

## Success criteria

- One unique-origin HTTPS URL opens the same complete product on desktop and mobile without a local server or LAN.
- Login protects every learner record and AI endpoint.
- A practice started on one device appears on the other after sync without duplication or data loss.
- Listening, Reading, Writing, and Speaking all have complete practice and review flows; official Listening/Reading items without a trusted private key are visibly self-reviewed, never falsely auto-marked.
- Writing and Speaking AI feedback is evidence-based, versioned, cost-bounded, and clearly non-official.
- Official resources remain on official hosts and no copyrighted IELTS file enters GitHub or deployment artifacts.
- The interface meets the quiet assessment studio visual specification and accessibility criteria.
- GitHub push can rebuild and deploy the combined Worker site; production smoke checks pass.
- Normal single-learner hosting remains within free GitHub/Cloudflare quotas, with model spend blocked at the configured monthly budget.
