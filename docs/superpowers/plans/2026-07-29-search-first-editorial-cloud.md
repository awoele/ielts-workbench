# Search-first Editorial Cloud Implementation Plan

> **For agentic workers:** implement task-by-task with independent review gates. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a private search-first editorial reading workflow that finds current articles, turns a selected URL into a bilingual IELTS learning issue, stores durable artifacts in the existing private cloud, and feeds saved excerpts into Review.

**Architecture:** Google Agent Search owns discovery. A separate Gemini Interactions background job with URL Context owns transformation. D1 stores metadata and job state; the existing private GCS bucket stores generated documents and imported legacy assets. The browser only calls authenticated Worker routes and never receives cloud credentials.

**Tech Stack:** React, TypeScript, Hono/Cloudflare Worker, D1, Google Agent Search REST, Gemini Interactions REST, Google Cloud Storage REST, Vitest, Sites.

## Global Constraints

- Keep the existing stateless AI review and vocabulary paths on `store:false`; editorial generation is a separate stored background interaction.
- Never use Gemini grounding links as crawl targets. Discovery results must come from Google Agent Search.
- Never expose Gemini, Google OAuth, or service-account secrets in client code, build artifacts, logs, fixtures, or git.
- Keep third-party source material referenced by URL; generated issues contain learning transformations and short excerpts, not mirrored articles or copied images.
- Delete the Gemini interaction after terminal success or failure handling.
- Preserve the private GCS bucket and existing authentication boundary.

---

### Task 1: Editorial contracts and D1 schema

**Files:**
- Create: `web/src/shared/editorial.ts`
- Create: `web/migrations/0006_editorial.sql`
- Create: `web/tests/unit/editorial-contract.test.ts`
- Create: `web/tests/worker/editorial-migration.test.ts`

**Interfaces:**
- Produces: search result, generation job, article summary, reader document, asset record, and error schemas.
- Consumes: authenticated user/device scope already used by cloud attempt history.

- [ ] Write failing schema tests for valid payloads, malformed URLs, unsupported states, oversized excerpts, and missing bilingual sections.
- [ ] Write a migration test that creates `editorial_articles`, `editorial_documents`, `editorial_search_results`, `editorial_generations`, and `editorial_assets` with indexes for owner, status, and recency.
- [ ] Run `npm --prefix web run test:unit -- editorial-contract editorial-migration` and confirm failure.
- [ ] Implement Zod contracts and migration with foreign keys and idempotent indexes.
- [ ] Re-run targeted tests and `npm --prefix web run typecheck`.
- [ ] Commit: `Add editorial cloud contracts and schema`.

### Task 2: Google OAuth and Agent Search adapter

**Files:**
- Create: `web/src/worker/google/oauth.ts`
- Create: `web/src/worker/editorial/agent-search.ts`
- Create: `web/tests/worker/google-oauth.test.ts`
- Create: `web/tests/worker/agent-search.test.ts`
- Modify: `web/src/worker/env.ts`

**Interfaces:**
- Produces: `getGoogleAccessToken(env)` and `searchEditorialSources(query, options, env)`.
- Consumes: `GOOGLE_SERVICE_ACCOUNT_JSON_B64`, `GOOGLE_CLOUD_PROJECT`, `AGENT_SEARCH_LOCATION`, `AGENT_SEARCH_DATA_STORE_ID`.

- [ ] Write failing OAuth tests for JWT claims, RS256 signing, token caching before expiry, redacted provider failures, and missing configuration.
- [ ] Write failing search tests for query normalization, page-size bounds, allowed HTTPS results, duplicate removal, timeout, quota failure, and empty results.
- [ ] Run `npm --prefix web run test:worker -- google-oauth agent-search` and confirm failure.
- [ ] Implement Web Crypto JWT assertion and OAuth token exchange without adding a server SDK.
- [ ] Implement Agent Search REST mapping into the shared result contract; retain only title, URL, source, snippet, and discovery timestamp.
- [ ] Re-run targeted tests and typecheck.
- [ ] Commit: `Add private editorial source search`.

### Task 3: Gemini background editorial generation

**Files:**
- Create: `web/src/worker/ai/gemini-editorial.ts`
- Create: `web/tests/worker/gemini-editorial.test.ts`
- Modify: `web/src/worker/ai/gemini.ts`

**Interfaces:**
- Produces: `startEditorialGeneration`, `getEditorialGeneration`, and `deleteEditorialInteraction`.
- Consumes: one selected HTTPS URL, IELTS level, optional learning focus, structured reader schema, and `GEMINI_API_KEY`.

- [ ] Write failing tests for `background:true`, `store:true`, URL Context, API revision header, structured output, polling states, timeout, refusal, deletion, and secret-safe errors.
- [ ] Assert existing review/vocabulary tests still prove `store:false`.
- [ ] Run `npm --prefix web run test:worker -- gemini-editorial gemini-provider ai-request-safety` and confirm only new tests fail.
- [ ] Implement a dedicated adapter; do not weaken or overload the existing stateless adapter.
- [ ] Enforce bounded polling and delete terminal interactions after persisting the normalized result or failure.
- [ ] Re-run targeted tests and typecheck.
- [ ] Commit: `Add Gemini editorial background generation`.

### Task 4: D1 repository and authenticated Worker routes

**Files:**
- Create: `web/src/worker/db/editorial-repository.ts`
- Create: `web/src/worker/routes/editorial.ts`
- Create: `web/tests/worker/editorial-repository.test.ts`
- Create: `web/tests/worker/editorial-routes.test.ts`
- Modify: `web/src/worker/index.ts`

**Routes:**
- `POST /api/editorial/search`
- `POST /api/editorial/generations`
- `GET /api/editorial/generations/:id`
- `GET /api/editorial/articles`
- `GET /api/editorial/articles/:slug`
- `DELETE /api/editorial/articles/:slug`

- [ ] Write failing repository tests for owner isolation, idempotent source reuse, ordered listings, state transitions, and safe deletion.
- [ ] Write failing route tests for authentication, validation, rate limits, search, job start/status, article read/list/delete, and provider-safe errors.
- [ ] Run `npm --prefix web run test:worker -- editorial-repository editorial-routes` and confirm failure.
- [ ] Implement parameterized D1 access and authenticated routes using the current access-token middleware.
- [ ] Store generation lifecycle separately from final article metadata so interrupted jobs are recoverable.
- [ ] Re-run tests and typecheck.
- [ ] Commit: `Expose authenticated editorial cloud routes`.

### Task 5: Private GCS document storage and proxy

**Files:**
- Create: `web/src/worker/storage/gcs.ts`
- Create: `web/tests/worker/gcs-storage.test.ts`
- Modify: `web/src/worker/routes/editorial.ts`
- Modify: `web/src/worker/env.ts`
- Modify: `web/wrangler.jsonc`

**Interfaces:**
- Produces: put/get/delete operations under deterministic `editorial/{owner}/{article}/` object prefixes.
- Consumes: `GCS_BUCKET_NAME` and the server-only Google credential.

- [ ] Write failing tests for OAuth authorization, encoded object paths, JSON/PDF/image content types, size limits, owner-scoped prefixes, not-found behavior, and redacted failures.
- [ ] Run `npm --prefix web run test:worker -- gcs-storage editorial-routes` and confirm failure.
- [ ] Implement GCS JSON/Media REST access with no public object ACL and no signed credential in the browser.
- [ ] Persist the normalized reader JSON in GCS and only a storage pointer plus summary metadata in D1.
- [ ] Add authenticated streaming for owned documents/assets and verify cache headers are private.
- [ ] Re-run tests and typecheck.
- [ ] Commit: `Store editorial documents in private GCS`.

### Task 6: Search-first editorial library UI

**Files:**
- Create: `web/src/client/editorial/api.ts`
- Create: `web/src/client/editorial/state.ts`
- Create: `web/src/client/pages/EditorialLibraryPage.tsx`
- Create: `web/tests/client/editorial-library-page.test.tsx`
- Modify: `web/src/client/App.tsx`
- Modify: `web/src/client/pages/LibraryPage.tsx`

**Behavior:**
- `/library/editorial` opens with a prominent search field, recent generated issues, and no poster-grid feed.
- Search results are selectable source rows; generation starts only after an explicit selection.
- Running generation survives route changes through server job state and can be resumed on return.

- [ ] Write failing client tests for search, empty/error/loading states, selected result, generation start/poll/recovery, article navigation, and mobile ordering.
- [ ] Run `npm --prefix web run test:client -- editorial-library-page` and confirm failure.
- [ ] Implement the typed client adapter and page without exposing provider details or raw source HTML.
- [ ] Link the editorial section from the Library index and add exact route handling.
- [ ] Re-run targeted tests, typecheck, and client suite.
- [ ] Commit: `Add search-first editorial library`.

### Task 7: Responsive bilingual reader and Review bridge

**Files:**
- Create: `web/src/client/components/EditorialReader.tsx`
- Create: `web/src/client/pages/EditorialReaderPage.tsx`
- Create: `web/src/client/styles/editorial.css`
- Create: `web/tests/client/editorial-reader.test.tsx`
- Modify: `web/src/client/App.tsx`
- Modify: `web/src/client/review/repository.ts`

**Behavior:**
- Desktop uses aligned English/Chinese reading columns inside a restrained editorial canvas.
- Mobile stacks each bilingual unit and keeps readable type, stable margins, and touch-safe controls.
- A sentence, phrase, or vocabulary item can be saved into Review without duplicating an existing excerpt.

- [ ] Write failing tests for article loading, unavailable document, bilingual section order, save-to-review, duplicate handling, source attribution, and deletion.
- [ ] Run `npm --prefix web run test:client -- editorial-reader` and confirm failure.
- [ ] Implement the reader using the approved legacy visual tokens: warm paper, black ink, coral accent, serif reading face, and sans-serif controls.
- [ ] Add review-excerpt adapters that preserve source URL, article slug, original sentence, translation, and next-review time.
- [ ] Verify at 1440px, 768px, and 390px with no horizontal overflow and no clipped action controls.
- [ ] Re-run targeted tests, typecheck, and client suite.
- [ ] Commit: `Add bilingual editorial reader and review bridge`.

### Task 8: Legacy external-reading importer

**Files:**
- Create: `web/scripts/import-legacy-editorial.mjs`
- Create: `web/scripts/legacy-editorial-manifest.schema.json`
- Create: `web/tests/scripts/import-legacy-editorial.test.ts`
- Create: `docs/editorial/legacy-import.md`

**Input:**
- Private source directory: `D:/Documents/随便/output`.
- Destination bucket: `ielts-workbench-private-337893304981`.

- [ ] Write failing tests against temporary fixtures for three paired desktop/mobile issues, image/PDF assets, Unicode paths, checksums, dry-run mode, repeat imports, and partial failures.
- [ ] Run `npm --prefix web run test:unit -- import-legacy-editorial` and confirm failure.
- [ ] Implement a manifest-first importer that never copies the private source tree into git.
- [ ] Upload assets under deterministic prefixes, write D1 article/document rows through the authenticated admin import endpoint, and record checksums.
- [ ] Run dry-run and real import; verify three issues, six HTML pages, eleven images, and ten PDFs are accounted for without public ACLs.
- [ ] Document exact rerun and rollback commands without embedding credentials.
- [ ] Commit: `Add repeatable legacy editorial importer`.

### Task 9: Cloud provisioning and secret-safe configuration

**Files:**
- Create: `web/scripts/provision-agent-search.mjs`
- Create: `docs/editorial/cloud-setup.md`
- Modify: `web/scripts/scrub-build-secrets.mjs`
- Modify: `web/scripts/audit-dist.mjs`
- Modify: `web/tests/unit/artifact-audit.test.ts`
- Modify: `web/.openai/hosting.json`

- [ ] Write failing artifact-audit tests for Google private keys, service-account JSON, OAuth token fragments, bucket credentials, Gemini keys, and known secret variable names.
- [ ] Run `npm --prefix web run test:unit -- artifact-audit` and confirm failure.
- [ ] Implement an idempotent provisioning script for Agent Search data store and serving config; print resource identifiers only.
- [ ] Extend build scrubbing and audits while keeping `.openai/hosting.json` limited to resource bindings and public identifiers.
- [ ] Configure Sites secrets for Google credential, Gemini key, project, data-store identifiers, and private bucket.
- [ ] Run artifact audit against the production build and verify no secret material is present.
- [ ] Commit: `Harden editorial cloud configuration`.

### Task 10: End-to-end verification, publication, and rollback proof

**Files:**
- Modify: `web/README.md`
- Create: `docs/editorial/release-checklist.md`

- [ ] Apply `0006_editorial.sql` to the bound D1 database and verify all five table groups and indexes.
- [ ] Run `npm --prefix web run typecheck`.
- [ ] Run `npm --prefix web run test:unit`.
- [ ] Run `npm --prefix web run test:worker`.
- [ ] Run `npm --prefix web run test:client`.
- [ ] Run `npm --prefix web run build` and the existing Sites preparation/artifact-audit workflow.
- [ ] Locally verify login, search, source selection, background generation, reader, save-to-review, legacy issue, deletion, and mobile layout.
- [ ] Commit the verified integration: `Ship search-first editorial learning workflow`.
- [ ] Push `master`, save a Sites version, deploy it, and verify the production domain with an authenticated smoke test.
- [ ] Prove rollback by documenting the previous Sites version and ensuring the new migration is additive.

## Definition of Done

- The editorial library is search-first, not a pasted-link wall or an external-link directory.
- A search result can become a generated bilingual issue without exposing provider credentials.
- Generated and imported content loads on desktop and phone through the public domain, while storage remains private.
- Saved excerpts appear in Review with traceable provenance and due-review scheduling.
- Stateless assessment requests still use `store:false`; stored editorial interactions are deleted after terminal handling.
- All tests, build audits, migration checks, push, Sites save/deploy, and production smoke tests are command-backed.
