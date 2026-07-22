# Cloud IELTS Foundation and Premium Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a locally verified and Cloudflare-deployable full-stack foundation with a premium responsive React shell, a public-safe 33-item catalog, single-user authentication, D1 sessions, and automated GitHub validation while preserving the existing local workbench.

**Architecture:** Add an independent `web/` application so the current `app/` and Python runtime remain operational. Vite builds one React SPA and one same-origin Cloudflare Worker; Hono owns `/api/v1`, D1 stores only authentication/session state in this milestone, and an allowlisted catalog adapter exposes synthetic exercises plus official source locators without copying official files or task text. Later plans add synchronized practice, AI review, and production hardening on these contracts.

**Tech Stack:** Node 24, npm 11, TypeScript 5.9.3, React 19.2.8, Vite 8.1.5, `@cloudflare/vite-plugin` 1.46.0, Wrangler 4.113.0, Hono 4.12.31, Zod 4.4.3, Vitest 4.1.10, `@cloudflare/vitest-pool-workers` 0.18.7, Testing Library 16.3.2, Playwright 1.61.1, Cloudflare Workers Static Assets, Cloudflare D1, GitHub Actions.

## Global Constraints

- Work from `D:\Documents\雅思`; preserve `app/`, `runtime/`, `start.ps1`, the local Skill, and all current tests.
- This is plan 1 of 4: foundation/shell, synchronized practice, AI Writing/Speaking, then production hardening/launch. Complete and verify each plan before starting the next.
- Serve the React app and `/api/v1` from one unique Worker origin. Production rejects cross-origin browser mutations; local development permits only explicit localhost origins.
- Never commit, bundle, upload, log, or expose IELTS PDFs, MP3s, extracted official question text, trusted answer material, `data/generated/`, `private-materials/`, learner history, access phrases, session tokens, or provider keys.
- The deployable catalog may contain all four synthetic exercises and only allowlisted metadata/source locators for the 29 official samples. Official items remain `self_review` or `coach_review`; no official answer is invented.
- Keep secrets out of `wrangler.jsonc`, `.github/`, frontend JavaScript, D1 plaintext columns, logs, and build output. JavaScript never receives the opaque session token.
- Use an `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` cookie named `ielts_session`; store only its SHA-256 hash in D1.
- Use the quiet-assessment-studio visual system exactly: `#F6F3EC` paper, `#FFFDF8` surface, `#17202A` ink, `#68717A` muted, `#D9D4CA` line, `#3157D5` accent, `#B34B3F` signal; no gradients, glassmorphism, remote fonts, analytics, ads, emoji navigation, or decorative dashboard charts.
- Release criteria include WCAG AA contrast, visible focus, reduced motion, semantic landmarks, 44 px touch targets, 390 px mobile without horizontal overflow, and identical feature access on desktop/mobile.
- Use strict schemas and stable errors shaped as `{ "error": { "code": string, "message": string, "fields"?: Record<string,string> } }`.
- Follow TDD and make one focused commit after every task. Do not stage unrelated files.

## File and interface map

- `web/src/shared/contracts.ts` is the only client/Worker TypeScript contract source for foundation APIs; Worker bindings stay in `web/src/worker/env.ts` and are never imported by the browser.
- `web/src/worker/index.ts` composes middleware and routes; route files perform HTTP adaptation only.
- `web/src/worker/auth/` owns verifier comparison, random session creation, cookie rules, and D1 session lookup.
- `web/src/worker/catalog/` owns the public-safe allowlist and never imports ignored paths at runtime.
- `web/src/client/api/client.ts` is the only browser fetch wrapper.
- `web/src/client/app/SessionProvider.tsx` is the only authentication state owner; it stores status, never a token.
- `web/src/client/styles/` owns visual tokens, reset/base rules, layout, and components in separate focused files.
- `web/content/catalog.v1.json` is a committed generated artifact with a strict allowlist; `web/scripts/build-public-catalog.mjs` is the maintainer-only refresh path.
- `web/migrations/0001_auth.sql` is forward-only and creates only foundation tables.

---

### Task 1: Scaffold the isolated Cloudflare React application

**Files:**

- Modify: `.gitignore`
- Create: `web/package.json`
- Create: `web/package-lock.json`
- Create: `web/index.html`
- Create: `web/tsconfig.json`
- Create: `web/tsconfig.app.json`
- Create: `web/tsconfig.worker.json`
- Create: `web/tsconfig.node.json`
- Create: `web/vite.config.ts`
- Create: `web/wrangler.jsonc`
- Create: `web/src/client/main.tsx`
- Create: `web/src/client/App.tsx`
- Create: `web/src/worker/index.ts`
- Create: `web/src/worker/env.ts`
- Create: `web/src/shared/contracts.ts`
- Create: `web/tests/worker/health.test.ts`
- Create: `web/vitest.client.config.ts`
- Create: `web/vitest.worker.config.ts`

**Interfaces:**

- Produces Worker-only `Env`, shared `HealthResponse`, and a default Worker export consumed by all later tasks.
- Preserves the existing `app/package.json` toolchain unchanged.

- [ ] **Step 1: Add a failing Worker health contract test.**

```ts
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/health", () => {
  it("returns the stable public health contract", async () => {
    const response = await SELF.fetch("https://example.test/api/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      schema_version: "health.v1",
      status: "ok",
      app_version: "test",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
```

- [ ] **Step 2: Create the pinned package/configuration files and install exactly the declared dependencies.** After the runner configuration exists but before `worker/index.ts` handles health, run `npm --prefix web run test:worker`; expected: FAIL because `/api/v1/health` returns `404`. `package.json` scripts must be:

```json
{
  "dev": "vite",
  "build": "vite build",
  "preview": "vite preview",
  "typecheck": "tsc -b --pretty false",
  "test": "npm run test:client && npm run test:worker",
  "test:client": "vitest run --config vitest.client.config.ts",
  "test:worker": "vitest run --config vitest.worker.config.ts",
  "test:e2e": "playwright test",
  "audit:dist": "node scripts/audit-dist.mjs"
}
```

Use `npm install --save-exact` so `package-lock.json` fixes every direct dependency. Because the pinned Cloudflare toolchain currently requests vulnerable `sharp@0.34.5`, add the verified root override `"sharp": "0.35.3"` and require a zero-vulnerability full `npm audit` before commit. Add `/web/node_modules/`, `/web/dist/`, `/web/.wrangler/`, `/web/.dev.vars*`, `!/web/.dev.vars.example`, `/web/.env*`, `/web/.local/`, `/web/playwright-report/`, and `/web/test-results/` to `.gitignore`.

Install runtime dependencies exactly:

```powershell
npm --prefix web install --save-exact react@19.2.8 react-dom@19.2.8 hono@4.12.31 zod@4.4.3
```

Install development dependencies exactly:

```powershell
npm --prefix web install --save-dev --save-exact typescript@5.9.3 vite@8.1.5 @vitejs/plugin-react@6.0.4 @cloudflare/vite-plugin@1.46.0 wrangler@4.113.0 vitest@4.1.10 @cloudflare/vitest-pool-workers@0.18.7 @cloudflare/workers-types@5.20260722.1 @testing-library/react@16.3.2 @testing-library/jest-dom@7.0.0 @testing-library/user-event@14.6.1 jsdom@29.1.1 @playwright/test@1.61.1 @types/react@19.2.17 @types/react-dom@19.2.3 @types/node@24.13.3
```

- [ ] **Step 3: Configure Vite and Workers.** `vite.config.ts` must use `react()` and `cloudflare()`. `wrangler.jsonc` must set `name: "ielts-workbench"`, `main: "src/worker/index.ts"`, `compatibility_date: "2026-07-22"`, `workers_dev: true`, `preview_urls: true`, `assets.not_found_handling: "single-page-application"`, and `assets.run_worker_first: ["/api/*"]`. Set non-secret test vars `APP_VERSION: "test"` and `ENVIRONMENT: "local"`; do not add a D1 binding until Task 3 creates it.

- [ ] **Step 4: Implement the minimal typed health route.** Define:

```ts
export interface HealthResponse {
  schema_version: "health.v1";
  status: "ok";
  app_version: string;
}
```

Define `Env` separately in `web/src/worker/env.ts` with `APP_VERSION: string` and `ENVIRONMENT: "local" | "preview" | "production"`.

The Worker handles only `/api/v1/health`, returns stable `{error:{code:"not_found",message:"API route not found."}}` JSON plus `Cache-Control: no-store` for other `/api/` paths, and leaves navigation/static routing to Workers Static Assets.

- [ ] **Step 5: Add a semantic React bootstrap.** `index.html` contains `lang="zh-CN"`, a skip-link target, viewport metadata, theme color, description, and one `#root`; `App.tsx` renders a temporary `<main id="main-content"><h1>IELTS Workbench</h1></main>` without local/private/127.0.0.1 copy.

- [ ] **Step 6: Add a minimal jsdom client Vitest configuration with `passWithNoTests: true`, then run the focused checks.** Run `npm --prefix web run typecheck`, `npm --prefix web test`, `npm --prefix web run build`, and `npm --prefix web audit`. Expected: health/JSON-404 tests pass, the empty client suite exits successfully, TypeScript emits no error, Vite creates both client and Worker build output, and npm reports zero vulnerabilities.

- [ ] **Step 7: Re-run the existing local baselines.** Run `npm --prefix app run check`, `npm --prefix app test`, and the 87-test Python suite. Expected: all existing checks remain green.

- [ ] **Step 8: Commit.**

```powershell
git add .gitignore web
git commit -m "feat: scaffold cloud IELTS application"
```

### Task 2: Create the public-safe catalog contract and adapter

**Files:**

- Create: `web/src/shared/catalog.ts`
- Create: `web/src/worker/catalog/public-catalog.ts`
- Create: `web/src/worker/routes/catalog.ts`
- Create: `web/scripts/build-public-catalog.mjs`
- Create: `web/scripts/audit-dist.mjs`
- Create: `web/content/catalog.v1.json`
- Create: `web/tests/unit/catalog-boundary.test.ts`
- Create: `web/tests/worker/catalog.test.ts`
- Modify: `web/vitest.client.config.ts`
- Modify: `web/src/worker/index.ts`

**Interfaces:**

- Produces `CatalogItem`, `CatalogResource`, `CatalogResponse`, `loadPublicCatalog()`, and `GET /api/v1/catalog`.
- `CatalogItem` includes `exercise_id`, title, exam variant, skill, part, task type, difficulty, duration, question count, source class, marking mode, response schema, public content blocks, and official source locator/resources.

- [ ] **Step 1: Write failing boundary tests.** Parse `web/content/catalog.v1.json`, require exactly 33 unique exercises and `{listening:9, reading:14, writing:6, speaking:4}`, and recursively reject keys matching the set below. Run `npm --prefix web run test:client -- catalog-boundary`; expected: FAIL because the catalog contract/artifact does not exist.

```ts
const forbiddenKeys = new Set([
  "exact_key", "accepted", "answer_refs", "relative_path",
  "filesystem_path", "local_path", "transcript", "learner_notes",
]);
```

Assert every official item has `source_class: "official_sample"`, `marking_mode` in `self_review | coach_review`, at least one exact `https://ielts.org/` or `https://ielts.org/cdn/` locator, and no official `content_blocks` containing copied prompt/passages.

- [ ] **Step 2: Define strict catalog types and Zod schemas.** Use literal schema version `catalog.v1`, the four skills, source classes `synthetic | official_sample`, presentation modes `inline_if_allowed | official_new_tab`, and marking modes `objective | self_review | coach_review`. `parseCatalog(raw)` must reject unknown keys.

- [ ] **Step 3: Implement the maintainer refresh script with an explicit allowlist.** It reads the committed synthetic bank, the local ignored generated official bank, and the committed source catalog; it emits only the fields named in `CatalogItem`. For official items it replaces every local `relative_path` with the matching catalog asset's exact official URL and carries only page start/end. It must refuse generation unless the input counts are 4 synthetic and 29 official, every referenced asset hash is present, and all official answer arrays are empty.

- [ ] **Step 4: Generate and inspect `web/content/catalog.v1.json`.** Keep full original synthetic prompts/content/response fields; keep only generic response fields and page/source locators for official exercises. Run the boundary test before staging the artifact.

- [ ] **Step 5: Add `loadPublicCatalog()` and `GET /api/v1/catalog`.** The route returns `{schema_version:"catalog.v1", items:[...]}` with `Cache-Control: public, max-age=300, stale-while-revalidate=86400` and an ETag derived from the committed catalog bytes. It never reads `data/generated` or `private-materials` at runtime.

- [ ] **Step 6: Test filtering and redaction at the Worker boundary.** Assert skill/source query filters work, invalid filters return `400 invalid_query`, ETag returns `304`, and the serialized response contains none of the forbidden keys or ignored directory names. Add the first `audit-dist.mjs` implementation to scan built text/JSON for the same forbidden keys and paths; Task 7 expands it with binary, size, and URL checks.

- [ ] **Step 7: Run `npm --prefix web test`, typecheck, build, and `audit:dist`.** Expected: 33 safe catalog items and zero forbidden artifact matches.

- [ ] **Step 8: Commit.**

```powershell
git add web/content web/scripts web/src/shared web/src/worker web/tests web/vitest.client.config.ts
git commit -m "feat: expose public-safe IELTS catalog"
```

### Task 3: Add D1 authentication storage and secret provisioning

**Files:**

- Create: `web/migrations/0001_auth.sql`
- Create: `web/src/worker/db/session-repository.ts`
- Create: `web/src/worker/auth/crypto.ts`
- Create: `web/src/worker/auth/cookies.ts`
- Create: `web/src/worker/auth/session.ts`
- Create: `web/scripts/create-access-verifier.mjs`
- Create: `web/.dev.vars.example`
- Create: `web/tests/worker/auth-storage.test.ts`
- Modify: `web/src/worker/env.ts`
- Modify: `web/src/shared/contracts.ts`
- Modify after local verification: `web/wrangler.jsonc`
- Modify: `web/vitest.worker.config.ts`

**Interfaces:**

- Produces `SessionRepository.create/findValid/revoke`, `verifyAccessPhrase()`, `issueSession()`, `readSessionCookie()`, and `requireSession()`.
- Adds `DB: D1Database` and secret `AUTH_ACCESS_VERIFIER` to the Worker-only `Env`.

- [ ] **Step 1: Write failing storage/crypto tests.** Cover SHA-256 access verifier comparison, constant-length comparison, 32-byte random tokens, token hash storage, expiry, revocation, and prove the plaintext phrase/token never appears in D1 query results. Run `npm --prefix web run test:worker -- auth-storage`; expected: FAIL because the migration and repository are absent.

- [ ] **Step 2: Add the forward-only migration.** Create:

```sql
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT NOT NULL
);
CREATE INDEX sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE login_attempts (
  actor_hash TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  failure_count INTEGER NOT NULL CHECK (failure_count >= 0),
  blocked_until TEXT
);
```

- [ ] **Step 3: Implement fast high-entropy phrase verification.** `create-access-verifier.mjs` generates a 24-byte base64url phrase and writes only its SHA-256 hex digest to an ignored `.dev.vars`; it writes the phrase once to an ignored `web/.local/access-phrase.txt` with a warning that the file is the only local copy. `verifyAccessPhrase` hashes the submitted phrase and compares 32 decoded bytes without an early return.

- [ ] **Step 4: Implement session persistence.** A successful login creates 32 random bytes, hashes them with SHA-256 for D1, stores a seven-day UTC expiry, and returns the raw token only to the cookie writer. `findValid` rejects missing, revoked, or expired rows and updates `last_used_at` at most once per hour.

- [ ] **Step 5: Configure Worker tests with isolated D1.** Use `readD1Migrations()` and `applyD1Migrations()` from the Cloudflare Vitest integration before tests. Run `npm --prefix web run test:worker`; expected: each test file receives isolated storage.

- [ ] **Step 6: Add a local D1 binding and apply the migration.** Use the intentional local-only database ID `11111111-1111-4111-8111-111111111111`, database name `ielts-workbench-local`, binding `DB`, `migrations_dir: "migrations"`, and `secrets.required: ["AUTH_ACCESS_VERIFIER"]`. Run `npm exec --prefix web -- wrangler d1 migrations apply DB --local` and confirm one applied migration.

- [ ] **Step 7: Commit without generated secrets or local D1 state.**

```powershell
git add web/migrations web/src/worker/auth web/src/worker/db web/src/worker/env.ts web/src/shared/contracts.ts web/scripts/create-access-verifier.mjs web/.dev.vars.example web/wrangler.jsonc web/vitest.worker.config.ts web/tests/worker/auth-storage.test.ts
git commit -m "feat: add secure D1 sessions"
```

### Task 4: Expose login, session, and logout with same-origin defenses

**Files:**

- Create: `web/src/worker/http/errors.ts`
- Create: `web/src/worker/http/origin.ts`
- Create: `web/src/worker/http/security-headers.ts`
- Create: `web/src/worker/routes/auth.ts`
- Create: `web/public/_headers`
- Create: `web/tests/worker/auth-routes.test.ts`
- Modify: `web/src/worker/index.ts`
- Modify: `web/src/shared/contracts.ts`

**Interfaces:**

- Produces `POST /api/v1/auth/login`, `GET /api/v1/auth/session`, and `POST /api/v1/auth/logout`.
- Produces middleware `assertMutationOrigin(request, env)` and stable `ApiError` responses.

- [ ] **Step 1: Write failing route tests.** Assert wrong phrase `401 invalid_credentials`, repeated failures `429 login_rate_limited`, successful login `204` with `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`, session check returns `{authenticated:true, expires_at}`, logout revokes and clears the cookie with `Max-Age=0`, and JavaScript-readable response bodies never contain a token. Run `npm --prefix web run test:worker -- auth-routes`; expected: FAIL with unregistered auth routes.

- [ ] **Step 2: Add cross-origin/security tests.** Production POSTs without the exact request origin return `403 invalid_origin`; `Origin: https://awoele.github.io` is rejected. API responses set CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`, and private/auth responses use `Cache-Control: no-store`. Add `public/_headers` with the same document policy so Workers Static Assets, not only API responses, receive CSP and security headers.

- [ ] **Step 3: Implement structured errors and origin validation.** Public GET health/catalog may be called without an `Origin`. Session GET may omit `Origin` for a same-origin navigation but rejects a present mismatched origin; every mutation requires `Origin === new URL(request.url).origin` in production. Local mode accepts only `http://127.0.0.1:<port>` and `http://localhost:<port>`. Never emit an `Access-Control-Allow-Origin` header.

- [ ] **Step 4: Implement login rate limiting.** Compute `actor_hash = HMAC-SHA256(AUTH_ACCESS_VERIFIER, CF-Connecting-IP)` before writing D1; retain no raw IP. Allow five failures in 15 minutes, then block for 15 minutes. A successful login deletes the actor row.

- [ ] **Step 5: Implement routes and cookie lifecycle.** Parse JSON with Zod, cap login bodies at 4 KiB, use generic credential errors, set the cookie only after D1 success, and make logout idempotent.

- [ ] **Step 6: Run worker tests and inspect headers with `wrangler dev`.** Expected: authenticated session works locally, sibling-origin mutation is rejected, and no auth secret/token appears in console output.

- [ ] **Step 7: Commit.**

```powershell
git add web/public/_headers web/src/worker/http web/src/worker/routes/auth.ts web/src/worker/index.ts web/src/shared/contracts.ts web/tests/worker/auth-routes.test.ts
git commit -m "feat: protect cloud IELTS sessions"
```

### Task 5: Build the authentication-aware client shell and API boundary

**Files:**

- Create: `web/src/client/api/client.ts`
- Create: `web/src/client/app/SessionProvider.tsx`
- Create: `web/src/client/app/router.ts`
- Create: `web/src/client/components/AppShell.tsx`
- Create: `web/src/client/components/NavigationRail.tsx`
- Create: `web/src/client/components/MobileNavigation.tsx`
- Create: `web/src/client/components/AsyncState.tsx`
- Create: `web/src/client/pages/LoginPage.tsx`
- Create: `web/src/client/pages/TodayPage.tsx`
- Create: `web/src/client/pages/LibraryPage.tsx`
- Create: `web/tests/client/session.test.tsx`
- Create: `web/tests/client/navigation.test.tsx`
- Modify: `web/src/client/App.tsx`

**Interfaces:**

- Produces `api.request<T>()`, `SessionProvider`, `useSession()`, `navigate(path)`, and the desktop/mobile application shell.
- `SessionProvider` state is `checking | anonymous | authenticated`; it never stores a cookie or token.

- [ ] **Step 1: Write failing client tests.** Cover initial session check, login error, authenticated transition, `credentials:"same-origin"`, logout, retry after offline error, keyboard navigation, current-page `aria-current`, and no learner content rendered before authentication. Run `npm --prefix web run test:client -- session navigation`; expected: FAIL because the session provider and shell are absent.

- [ ] **Step 2: Implement the API client.** It uses same-origin relative URLs, `Accept: application/json`, JSON content type only with a body, one 15-second abort timeout, stable error decoding, and an `onUnauthorized` callback. Replace local-only error copy with cloud/offline language.

- [ ] **Step 3: Implement authentication state.** On mount call `/api/v1/auth/session`; login posts only `{access_phrase}`, clears the input immediately after completion, and refetches session. On `401`, transition to anonymous without retaining the attempted phrase.

- [ ] **Step 4: Implement routing without a framework dependency.** Recognize `/`, `/library`, `/progress`, `/vocabulary`, and `/settings`; use `history.pushState`, `popstate`, and a route table. Unknown client routes go to `/library`; API routes remain Worker-owned.

- [ ] **Step 5: Build shell/navigation semantics.** Desktop uses a rail and `<main id="main-content">`; mobile uses bottom navigation with the same destinations. Disabled future pages show honest foundation copy, never fake progress. Login is a focused full-height page with one field, submit, privacy note, and visible retry state.

- [ ] **Step 6: Load and render the catalog.** Today recommends one synthetic diagnostic when there is no history. Library supports Academic/shared skill filters and lists 33 items with source, part/task, duration, review mode, and official-source behavior. Foundation does not pretend the practice workspace is complete; item actions explicitly say the synchronized workspace follows in plan 2.

- [ ] **Step 7: Run client tests, typecheck, and combined build.** Expected: session transitions pass and all 33 catalog items render through mocked API data.

- [ ] **Step 8: Commit.**

```powershell
git add web/src/client web/tests/client
git commit -m "feat: add authenticated IELTS application shell"
```

### Task 6: Implement the quiet-assessment-studio visual system

**Files:**

- Create: `web/src/client/styles/tokens.css`
- Create: `web/src/client/styles/base.css`
- Create: `web/src/client/styles/layout.css`
- Create: `web/src/client/styles/components.css`
- Create: `web/src/client/components/FolioMark.tsx`
- Create: `web/src/client/components/SourceBadge.tsx`
- Create: `web/public/icon.svg`
- Create: `web/public/manifest.webmanifest`
- Create: `web/tests/client/accessibility.test.tsx`
- Modify: `web/src/client/main.tsx`
- Modify: `web/index.html`

**Interfaces:**

- Produces reusable classes/components for the later practice, review, progress, vocabulary, and settings pages.

- [ ] **Step 1: Read and apply the `frontend-design` skill before editing visual files.** Preserve the approved editorial direction; do not substitute a component library or generic SaaS cards.

- [ ] **Step 2: Write failing structural accessibility tests.** Assert one `main`, a working skip link, labeled login control, visible text for every icon, current navigation state, no duplicate IDs, and status copy not conveyed by color alone. Run `npm --prefix web run test:client -- accessibility`; expected: FAIL before the approved structure and components exist.

- [ ] **Step 3: Define exact tokens.** Include the seven approved colors, system serif/sans stacks, an 8 px spacing scale, 1 px hairlines, three radii only, maximum reading measure `72ch`, answer panel width `clamp(320px, 30vw, 420px)`, motion durations `120ms/180ms/220ms`, and high-contrast focus ring `0 0 0 3px rgba(49,87,213,.28)`.

- [ ] **Step 4: Implement editorial layouts.** Desktop at `min-width: 1100px` uses `208px` navigation rail plus document stage; tablet at `768–1099px` collapses the rail; mobile below `768px` uses one column, safe-area-aware bottom navigation, and no viewport-fixed content that hides the keyboard. The folio number, ultramarine rule, and baseline-aligned evidence labels form the visual signature.

- [ ] **Step 5: Implement resilient states.** Loading skeletons preserve layout; offline/auth errors have one clear retry; timers/signals reserve vermilion for time pressure/errors; `prefers-reduced-motion` removes transforms/animated scrolling; forced-colors retains borders/focus.

- [ ] **Step 6: Add an original SVG monogram and web manifest.** The icon contains only project-owned geometric `IW`/folio shapes, no IELTS trademark artwork, and no raster/remote dependency.

- [ ] **Step 7: Run tests and manually inspect 1440×900, 1024×768, and 390×844.** Confirm no horizontal overflow, 44 px touch targets, readable long lines, consistent desktop/mobile information, and no layout shift on loading.

- [ ] **Step 8: Commit.**

```powershell
git add web/src/client/styles web/src/client/components web/public web/index.html web/tests/client/accessibility.test.tsx
git commit -m "feat: add premium responsive IELTS design system"
```

### Task 7: Add PWA caching, artifact audit, and browser verification

**Files:**

- Create: `web/public/sw.js`
- Create: `web/src/client/pwa/register.ts`
- Modify: `web/scripts/audit-dist.mjs`
- Create: `web/playwright.config.ts`
- Create: `web/tests/e2e/foundation.spec.ts`
- Modify: `web/src/client/main.tsx`
- Modify: `web/index.html`

**Interfaces:**

- Produces app-shell-only caching and a deterministic artifact/privacy audit.

- [ ] **Step 1: Write a failing artifact audit.** Expand the existing audit to recursively inspect `web/dist` and fail on `private-materials`, `data/generated`, `data/history`, `.dev.vars`, Windows drive paths, `OPENAI_API_KEY`, `AUTH_ACCESS_VERIFIER`, official PDF/MP3 magic, or files over 5 MiB. JSON/JS text may include only exact official source URLs present in the committed source catalog. Add a synthetic forbidden fixture to the audit test, run it, and confirm a non-zero exit before implementing the expanded scanner; remove only the test fixture after the scanner rejects it.

- [ ] **Step 2: Implement a narrow service worker.** Cache versioned same-origin app-shell assets after first successful load; never cache `/api/`, cross-origin official resources, login responses, or opaque responses. On activation delete only caches whose names start with `ielts-shell-` and are not current.

- [ ] **Step 3: Register PWA behavior safely.** Register only in production, expose a quiet update-ready state, and never block first render. Offline navigation falls back to cached `index.html`; authenticated API data is handled by later IndexedDB work, not Cache Storage.

- [ ] **Step 4: Add Playwright tests.** Use synthetic mocked catalog/auth responses to verify login page, authenticated Today/Library, desktop rail, mobile bottom navigation, 390 px no-overflow, focus traversal, reduced motion, and official links using `target="_blank" rel="noopener noreferrer"` when inline presentation is unavailable. Install the pinned browser with `npm exec --prefix web -- playwright install chromium` locally; CI uses `npm exec --prefix web -- playwright install --with-deps chromium`.

- [ ] **Step 5: Run `npm --prefix web test`, `test:e2e`, `build`, and `audit:dist`.** Expected: all checks pass and the deployable artifact contains no private or official binary material.

- [ ] **Step 6: Commit.**

```powershell
git add web/public/sw.js web/src/client/pwa web/scripts/audit-dist.mjs web/playwright.config.ts web/tests/e2e web/src/client/main.tsx web/index.html
git commit -m "test: verify cloud shell and deployment boundary"
```

### Task 8: Add CI, create the GitHub repository, and prepare Cloudflare deployment

**Files:**

- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/deploy.yml`
- Create: `web/scripts/smoke.mjs`
- Create: `docs/deployment/cloudflare.md`
- Create: `tests/runtime/test_cloud_deployment_contract.py`
- Modify: `README.md`
- Modify after D1 creation: `web/wrangler.jsonc`

**Interfaces:**

- Produces automatic validation on every push/PR and production deploy on verified pushes to `master` once the two Cloudflare GitHub secrets exist.

- [ ] **Step 1: Write the failing deployment contract test.** Assert the CI/deploy workflows use `actions/checkout@v6`, `actions/setup-node@v6`, `actions/setup-python@v6`, Node 24, Python 3.13, `cloudflare/wrangler-action@v3`, `contents: read`, production concurrency, D1 migration before deployment, and only `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_API_TOKEN` GitHub secrets. Run the focused Python test; expected: FAIL because the workflows are absent.

- [ ] **Step 2: Add CI.** Run the 87 Python tests, local app check/tests, `npm ci` in `web`, web typecheck/unit/Worker tests/build/artifact audit, install Chromium with Playwright's `--with-deps` command, and run the 390 px/desktop checks. Grant only `contents: read`.

- [ ] **Step 3: Add deployment workflow.** Trigger after CI succeeds on `master`, set `concurrency.group: production`, apply `wrangler d1 migrations apply DB --remote`, build, deploy through `cloudflare/wrangler-action@v3` with Wrangler `4.113.0`, then call `smoke.mjs` with the action's deployment URL. The only GitHub secrets are `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.

- [ ] **Step 4: Implement production smoke checks.** Require `/` and `/api/v1/health` status `200`, `/api/v1/auth/session` status `200` with `authenticated:false` for both a missing and forged cookie, same-origin unauthenticated logout status `204`, cross-origin logout status `403`, CSP/security headers, matching app version, and no response body secret patterns. Production smoke never uses the learner's phrase.

- [ ] **Step 5: Document one-time Cloudflare setup exactly.** Record commands to authenticate Wrangler, create `ielts-workbench-prod` in the APAC location, let Wrangler update `database_id`, apply migrations, set `AUTH_ACCESS_VERIFIER` directly as a Worker secret, create a narrowly scoped API token, and add only account ID/token to GitHub Actions secrets. State that `OPENAI_API_KEY` is added later in plan 3 and normal hosting remains on free tiers.

- [ ] **Step 6: Create the public GitHub repository and push only after the full repository privacy audit passes.** Run `git ls-files` boundary checks and a history secret/binary scan; then create `awoele/ielts-workbench`, add `origin`, and push `master`. Do not use Git LFS for prohibited official resources.

- [ ] **Step 7: Attempt Cloudflare authorization and deployment without asking for architecture choices.** If the machine has no Cloudflare session/token, stop only at the external authorization boundary, report the exact one-time login action, and continue all other local/GitHub work. After authorization, create D1, replace the intentional local ID with the actual production ID, set the Worker verifier secret, deploy, and record the real `workers.dev` URL.

- [ ] **Step 8: Run full regression and record evidence.** Run Python 87 tests, local frontend 5 tests, every web test/build/audit, GitHub Actions checks, production smoke, desktop browser, and 390 px browser. Update README with local and public URLs and mark foundation capabilities honestly.

- [ ] **Step 9: Commit and push.**

```powershell
git add .github README.md docs/deployment tests/runtime/test_cloud_deployment_contract.py web/wrangler.jsonc web/scripts/smoke.mjs
git commit -m "ci: publish cloud IELTS foundation"
git push -u origin master
```

## Foundation completion gate

- The existing Windows local app and Skill still pass all tests and run unchanged.
- The `web/` build has one Worker/static origin, public health/catalog, secure single-user login, premium Today/Library shell, and 33 public-safe exercise entries.
- D1 contains only session/rate-limit records; raw phrase and raw tokens are absent.
- The built artifact and Git history contain no prohibited official/private material or secret.
- Desktop and 390 px mobile show the same navigation and catalog capability without overflow.
- GitHub source is reusable and public. If Cloudflare authorization is available, the foundation URL is live; otherwise GitHub is pushed and the single external authorization step is precisely documented.
- The next automatic plan is `cloud-ielts-synchronized-practice`, which adds drafts, answer sheets, attempts, deterministic synthetic marking, history, progress, favorites, vocabulary, IndexedDB outbox, and cross-device reconciliation.
