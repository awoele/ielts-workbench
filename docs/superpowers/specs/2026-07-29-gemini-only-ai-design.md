# Gemini-only AI Design

## Goal

Replace the website's OpenAI-specific AI review and vocabulary extraction runtime with one server-side Gemini integration while preserving the existing browser contracts, privacy boundaries, validation, and rate limits.

## Product behavior

- Writing/Speaking review and vocabulary extraction use Gemini only.
- The public request and response schemas remain unchanged, so the existing pages do not need a provider selector.
- If Gemini is unavailable, the request fails with the existing stable learner-facing error family. The server never retries the same learner request through another provider.
- AI feedback remains practice feedback, not an official IELTS score or guaranteed band prediction.

## Provider architecture

Create `web/src/worker/ai/gemini.ts` as the only provider boundary. It calls the stateless Gemini Interactions API at `POST https://generativelanguage.googleapis.com/v1beta/interactions` with:

- `x-goog-api-key` authentication;
- model `gemini-3.6-flash`;
- `store: false` so prompts and outputs are not retained as Interaction resources;
- a system instruction and one user input string;
- `response_format` with `application/json` and the existing JSON Schema;
- bounded output tokens and the existing 55-second abort deadline.

The adapter returns only parsed provider text and normalized token usage. Callers retain their current Zod and source-grounding validation, so structurally valid but semantically invalid Gemini output is still rejected.

## Configuration and security

- Replace `OPENAI_API_KEY` and `OPENAI_BASE_URL` with server-only `GEMINI_API_KEY`.
- Keep the plaintext key only in ignored `web/.dev.vars` and the Sites production secret store.
- Never expose the key through browser code, error text, logs, Git, build output, source maps, URLs, or query parameters.
- Expand the artifact audit to reject `GEMINI_API_KEY` assignments and authorization-key-shaped values in deployable output.
- Validate the supplied key before deployment with the read-only Models endpoint; report only the HTTP status and model availability, never the key or response body.

## Error handling

- `401` and `403`: invalid or unauthorized Gemini credential.
- `429`: quota or rate limit exhausted.
- `408`, `500`, `503`, and `504`: temporary provider failure.
- safety/refusal or missing model output: stable refused/invalid-response errors.
- malformed or schema-invalid JSON: existing invalid-response errors.
- no automatic cross-provider fallback or hidden retry that could duplicate cost.

## Files and ownership

- `web/src/worker/ai/gemini.ts`: Gemini transport, response extraction, usage normalization, provider-safe errors.
- `web/src/worker/ai-review/review.ts`: IELTS review prompt, schema, and business validation.
- `web/src/worker/vocabulary/extract.ts`: vocabulary prompt, source-grounding and card validation using the shared Gemini adapter.
- `web/src/worker/env.ts`, `web/wrangler.jsonc`, `web/.dev.vars.example`: Gemini-only configuration.
- `web/scripts/audit-dist.mjs`: key leakage prevention.
- Worker/unit tests: request shape, output parsing, timeouts, refusal, quota, auth failure, semantic validation, and artifact leakage.

## Verification and release

Run the complete Worker and client tests, TypeScript typecheck, production build and artifact audit. Perform one authenticated AI review smoke test and one vocabulary extraction smoke test without saving learner text. Commit and push the exact validated source, save a Sites version from the same commit, deploy it, and confirm the production settings and AI routes.

