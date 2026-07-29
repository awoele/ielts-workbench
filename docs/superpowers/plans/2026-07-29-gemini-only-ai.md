# Gemini-only AI Implementation Plan

> **For agentic workers:** implement task-by-task with independent review gates. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace both website AI features with a secure Gemini-only provider and publish the validated result.

**Architecture:** A shared stateless Gemini Interactions adapter owns authentication, transport, output extraction, usage normalization, and provider-safe errors. AI review and vocabulary extraction keep their existing public contracts and business validation while consuming that adapter.

**Tech Stack:** TypeScript, Cloudflare Worker/Hono, Gemini Interactions REST API, Zod, Vitest, Sites.

## Global Constraints

- Never write or print the plaintext Gemini key outside ignored local secret storage and the Sites secret store.
- Preserve existing browser request/response contracts and authenticated rate limits.
- Do not retain prompts with Gemini: every request sets `store: false`.
- Do not call OpenAI or keep an OpenAI runtime fallback.
- Keep all assessment language framed as practice feedback.

---

### Task 1: Shared Gemini transport

**Files:**
- Create: `web/src/worker/ai/gemini.ts`
- Create: `web/tests/worker/gemini-provider.test.ts`

**Interfaces:**
- Produces: `generateGeminiStructured<T>(request, env): Promise<GeminiStructuredResult<T>>`
- Consumes: `GEMINI_API_KEY` from `Env`, a JSON Schema, system instruction, user input and output-token limit.

- [ ] Write failing tests for the Interactions request URL, `x-goog-api-key`, `store:false`, model, structured response format, output extraction, usage normalization, timeout, refusal, 401/403, 429 and 5xx handling.
- [ ] Run `npm --prefix web run test:worker -- gemini-provider` and confirm the provider module is missing.
- [ ] Implement the bounded fetch adapter without adding a client SDK dependency.
- [ ] Run the targeted provider tests and confirm they pass.

### Task 2: Migrate AI review

**Files:**
- Create: `web/src/worker/ai-review/review.ts`
- Modify: `web/src/worker/routes/ai-review.ts`
- Delete: `web/src/worker/ai-review/openielts.ts`
- Modify: `web/tests/worker/ai-request-safety.test.ts`
- Modify: `web/tests/worker/ai-provider-errors.test.ts`
- Modify: `web/tests/worker/ai-review.test.ts`

**Interfaces:**
- Consumes: `generateGeminiStructured` from Task 1.
- Produces: the unchanged `AiReviewResponse` contract.

- [ ] Change tests to expect Gemini-only configuration and provider behavior.
- [ ] Run the targeted AI review tests and confirm they fail against the OpenAI implementation.
- [ ] Move the IELTS prompt, schema and semantic validation into `review.ts`, call Gemini, and preserve response/error contracts.
- [ ] Update the route import and remove the OpenAI provider file.
- [ ] Run the targeted AI review tests and confirm they pass.

### Task 3: Migrate vocabulary extraction

**Files:**
- Modify: `web/src/worker/vocabulary/extract.ts`
- Modify: `web/tests/worker/ai-request-safety.test.ts`
- Modify: `web/tests/worker/vocabulary.test.ts` when route-level expectations require it.

**Interfaces:**
- Consumes: `generateGeminiStructured` from Task 1.
- Produces: the unchanged `VocabularyExtractionResponse` contract.

- [ ] Add failing request, refusal, auth, quota and semantic source-grounding tests for Gemini.
- [ ] Run the targeted vocabulary tests and confirm failure.
- [ ] Replace the OpenAI request/response code with the shared Gemini adapter while retaining de-duplication and excerpt verification.
- [ ] Run the targeted vocabulary tests and confirm they pass.

### Task 4: Configuration and secret leakage guard

**Files:**
- Modify: `web/src/worker/env.ts`
- Modify: `web/wrangler.jsonc`
- Modify: `web/.dev.vars.example`
- Modify: `web/scripts/audit-dist.mjs`
- Modify: `web/tests/unit/artifact-audit.test.ts`
- Modify: `web/vitest.worker.config.ts`
- Modify: `README.md`

**Interfaces:**
- Produces: one server-only `GEMINI_API_KEY` binding and a build audit that rejects leaked Gemini credentials.

- [ ] Add failing configuration and artifact-audit tests for `GEMINI_API_KEY` and authorization-key-shaped values.
- [ ] Remove OpenAI environment bindings and add the Gemini binding in Worker, local example, tests and documentation.
- [ ] Extend the build scrub/audit boundary without matching normal prose or test placeholders.
- [ ] Run unit tests and the production build audit.

### Task 5: Secret setup, live verification and release

**Files:**
- Ignored local state: `web/.dev.vars`
- Production secret: Sites environment variables

**Interfaces:**
- Consumes: the user-supplied Gemini key without printing it.
- Produces: verified local and production Gemini configuration.

- [ ] Validate the key with `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1`, recording only status/model availability.
- [ ] Store the key in ignored local configuration and the Sites secret store; remove obsolete OpenAI production variables.
- [ ] Run Worker tests, client tests, typecheck, build, artifact audit and `git diff --check`.
- [ ] Run authenticated local smoke tests for AI review and vocabulary extraction with non-personal synthetic inputs.
- [ ] Commit and push the exact validated source to GitHub and the Sites source branch.
- [ ] Save and deploy the Sites version, poll to success, and confirm the production route with non-personal synthetic input.

## Self-review

- Spec coverage: provider, both AI features, security, errors, tests, configuration and release are covered.
- Placeholder scan: no TBD/TODO or undefined follow-up steps remain.
- Type consistency: both feature modules consume one `generateGeminiStructured` result and preserve their existing public response contracts.
- Scope: no provider-selection UI, SDK dependency, background agent, conversation storage or unrelated refactor is included.

