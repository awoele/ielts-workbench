# Local IELTS Workbench Milestone 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a private, reusable IELTS Academic workbench with a local four-skill practice site, a Git-ignored official sample pack, append-only learning history, and a repository-scoped Codex coaching Skill.

**Architecture:** Importers produce one `bank.v1` contract; a Python 3.10+ standard-library runtime owns validation, resource safety, attempts, reports, CLI, and localhost HTTP; a zero-runtime-dependency TypeScript client calls only that API; `.agents/skills/ielts-workbench` reads the runtime's stable, read-only CLI contract. Copyrighted files and extracted official content remain outside Git under `private-materials/` and `data/generated/`.

**Tech Stack:** Python 3.10+ standard library, `unittest`, Vanilla TypeScript ES2022, `node:test`, PowerShell, Git, Codex Skill format.

## Global Constraints

- Work from `D:\Documents\雅思`; resolve all runtime paths from the repository root, never from the current directory.
- Use `C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe` for development validation on this machine.
- Bind HTTP only to `127.0.0.1`; do not add accounts, telemetry, analytics, CDNs, remote fonts, cloud storage, or hosted AI dependencies.
- Keep official PDFs, audio, extracted text, generated official banks, learner attempts, and built frontend output out of Git.
- Label committed exercises `synthetic`; never represent generated content as a real IELTS question or fabricate an official answer key.
- Synchronize only fixed HTTPS files on the explicit `ielts.org` / `cdn.ielts.org` allowlist. Do not scrape British Council, IDP, Inspera, paid Cambridge books, or bypass DRM.
- Treat deterministic marking and Codex coaching as practice feedback, never an official band prediction.
- Preserve MIT notices for adapted upstream skill material; do not copy GPL code into the MIT core.
- Use `apply_patch` for source edits and make one focused local commit after each completed task. Do not create or push a GitHub remote without separate user authorization.

---

## Task 1: Establish repository, privacy, and license boundaries

**Files:**

- Create: `.gitignore`
- Create: `LICENSE`
- Create: `README.md`
- Create: `THIRD_PARTY_NOTICES.md`
- Create: `licenses/english-exam-coach-MIT.txt`
- Create: `licenses/ielts-all-in-one-skills-MIT.txt`
- Create: `licenses/ielts-writing-review-skills-MIT.txt`
- Create: `licenses/ielts-buddy-third-party-sources.txt`
- Create: `private-materials/official/.gitkeep`
- Create: `data/generated/.gitkeep`
- Create: `data/history/.gitkeep`
- Create: `tests/runtime/test_git_boundaries.py`

- [ ] Write `test_git_boundaries.py` first. In a temporary repository-shaped directory, assert that `private-materials/official/pack/audio.mp3`, `data/generated/pack/bank.v1.json`, `data/history/attempts.v1.jsonl`, `app/dist/main.js`, and `app/node_modules/typescript/package.json` match the intended ignore rules, while `.gitkeep`, `data/fixtures/.../bank.v1.json`, schemas, and source files do not.

- [ ] Run the focused test and confirm it fails because the ignore policy does not exist:

```powershell
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -m unittest tests.runtime.test_git_boundaries -v
```

- [ ] Add the narrow ignore rules. Ignore directory contents with negated `.gitkeep` entries; do not broadly ignore all JSON, PDF, or audio because the synthetic fixture needs committed media.

- [ ] Write the MIT project license and third-party ledger. Record upstream repository URL, fixed commit, adapted source paths, destination paths, modification note, and retained license for:
  - `OleksiiDotsenko/english-exam-coach@5439b587f5d4c1be637d5fd0d7ad0074dcf8e342`.
  - `Jobo16/ielts-all-in-one-skills@32da781b7baffd56dfd76958ed272d65df64a67a`.

- [ ] Add a README boundary statement: the repository is reusable MIT code; official IELTS material is a private local cache and is not included or licensed by the project.

- [ ] Re-run the test and `git check-ignore -v` on representative paths; expect all private/generated examples to be ignored and the synthetic bank path to be unignored.

- [ ] Commit:

```powershell
git add .gitignore LICENSE README.md THIRD_PARTY_NOTICES.md licenses private-materials/official/.gitkeep data/generated/.gitkeep data/history/.gitkeep tests/runtime/test_git_boundaries.py
git commit -m "chore: establish private material boundaries"
```

## Task 2: Define `bank.v1` and create a synthetic four-skill fixture

**Files:**

- Create: `data/schemas/bank.v1.schema.json`
- Create: `data/schemas/attempt.v1.schema.json`
- Create: `data/schemas/progress.v1.schema.json`
- Create: `data/fixtures/synthetic-four-skill-v1/bank.v1.json`
- Create: `data/fixtures/synthetic-four-skill-v1/pack.manifest.json`
- Create: `data/fixtures/synthetic-four-skill-v1/media/listening-demo.wav`
- Create: `scripts/generate_synthetic_audio.py`
- Create: `runtime/__init__.py`
- Create: `runtime/errors.py`
- Create: `runtime/models.py`
- Create: `runtime/validation.py`
- Create: `tests/runtime/test_validation.py`

- [ ] Write failing validation tests for: exact `schema_version`, unique `exercise_id`, allowed exam variants/skills/field kinds/marking modes, positive question counts, POSIX-only relative resource paths, exact-key fields matching response fields, and all four skills appearing in the synthetic pack.

- [ ] Run:

```powershell
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -m unittest tests.runtime.test_validation -v
```

Expected: import or assertion failure before the models and parser exist.

- [ ] Implement immutable dataclasses for `BankDocument`, `LoadedPack`, `Exercise`, `ResponseField`, `MediaRef`, `AnswerRef`, `AttemptSubmission`, `AttemptRecord`, `ObjectiveScore`, and progress summaries. Implement `parse_bank_document(raw, bank_path=...)` and `parse_attempt_submission(raw)` with explicit field errors and no third-party dependency.

- [ ] Commit JSON schemas matching the implemented contract. `bank.v1` must include pack provenance and exercises; each exercise must include stable ID, exam variant, skill, part, task type, difficulty, duration, response schema, marking mode, copyright status, and `private_only`.

- [ ] Create four original exercises:
  - Listening Part 1: four short-text items, deterministic key, generated WAV.
  - Reading: an original short passage and four deterministic questions.
  - Writing Task 2: original prompt, long-text response, `coach_review`.
  - Speaking Part 2: original cue card, transcript/notes response, `coach_review`.

- [ ] Generate the WAV deterministically with Python's `wave` module. The script must synthesize only original text/cues and produce stable duration and sample format; store its SHA-256 in the fixture manifest.

- [ ] Re-run focused tests and confirm four exercises validate with no official/private content.

- [ ] Commit:

```powershell
git add data/schemas data/fixtures scripts/generate_synthetic_audio.py runtime tests/runtime/test_validation.py
git commit -m "feat: add versioned four-skill bank contract"
```

## Task 3: Load banks and enforce private resource containment

**Files:**

- Create: `runtime/settings.py`
- Create: `runtime/banks.py`
- Create: `runtime/resources.py`
- Create: `tests/runtime/test_banks.py`
- Create: `tests/runtime/test_resources.py`
- Create: `tests/runtime/test_windows_paths.py`

- [ ] Write failing tests for repository-root resolution from a nested/Chinese working directory, fixture and generated pack aggregation, duplicate exercise rejection, `academic` filters including `shared`, pack lookup, and unavailable official assets.

- [ ] Write failing traversal tests for `../`, backslashes, drive letters, UNC paths, absolute paths, percent-encoded traversal, manifest mismatches, symlink escapes where supported, and a resource that resolves outside its pack root.

- [ ] Implement `WorkspacePaths.from_project_root(root)`, `ExerciseFilters`, and `BankRepository.load/list/get/pack_for`. Generated banks live at `data/generated/<pack_id>/bank.v1.json`; their assets live at `private-materials/official/<pack_id>/`. Synthetic assets live beside the fixture bank.

- [ ] Implement `resolve_exercise_resource(...)`. A resource is served only if the exercise references its `asset_id`, the pack manifest maps that exact ID to the exact relative path, the normalized path stays under the pack root, and the file exists. Answer references require an explicit post-submission flag.

- [ ] Run:

```powershell
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -m unittest tests.runtime.test_banks tests.runtime.test_resources tests.runtime.test_windows_paths -v
```

- [ ] Commit:

```powershell
git add runtime/settings.py runtime/banks.py runtime/resources.py tests/runtime/test_banks.py tests/runtime/test_resources.py tests/runtime/test_windows_paths.py
git commit -m "feat: load banks with safe local resources"
```

## Task 4: Add deterministic marking, append-only attempts, reports, and CLI

**Files:**

- Create: `runtime/marking.py`
- Create: `runtime/attempts.py`
- Create: `runtime/reports.py`
- Create: `runtime/service.py`
- Create: `runtime/cli.py`
- Create: `runtime/__main__.py`
- Create: `tests/runtime/test_marking.py`
- Create: `tests/runtime/test_attempts.py`
- Create: `tests/runtime/test_reports.py`
- Create: `tests/runtime/test_cli.py`

- [ ] Write failing marking tests for trim, whitespace collapse, configured case folding, multi-choice set comparison, incorrect/missing answers, and a `None` score for `coach_review` or any exercise without a trusted exact key. Do not implement fuzzy matching.

- [ ] Write failing store tests for server-generated IDs/timestamps, required client UUID, idempotent replay, concurrent submissions, UTF-8 Chinese notes, byte-prefix preservation after append, lookup/filter/limit ordering, and corrupted lines being reported/skipped without rewriting the file.

- [ ] Implement `AttemptStore` with a process-local `threading.Lock`, UTF-8 LF writes, `flush`, and `os.fsync`. A duplicate `client_submission_id` must return the original record and must not append another line.

- [ ] Implement `build_progress`. Always return listening/reading/writing/speaking buckets. Compute `weakest` only from deterministic objective evidence and include evidence count; never emit a band estimate.

- [ ] Implement CLI contracts exactly:

```text
python -m runtime validate
python -m runtime report --json
python -m runtime attempts list --json --limit 20 [--skill reading]
```

The empty report must contain `schema_version: "progress.v1"`, `attempt_count: 0`, `last_attempt_at: null`, `weakest: null`, and all four skill rows.

- [ ] Run the four focused suites and exercise the three CLI commands from both the project root and `app/` directory.

- [ ] Commit:

```powershell
git add runtime tests/runtime/test_marking.py tests/runtime/test_attempts.py tests/runtime/test_reports.py tests/runtime/test_cli.py
git commit -m "feat: record attempts and build local progress"
```

## Task 5: Synchronize a private official IELTS Academic sample pack

**Files:**

- Create: `data/source-catalogs/ielts-org-academic-samples-2023.v1.json`
- Create: `data/schemas/source-catalog.v1.schema.json`
- Create: `data/schemas/pack-manifest.v1.schema.json`
- Create: `runtime/sources/__init__.py`
- Create: `runtime/sources/catalog.py`
- Create: `runtime/sources/downloader.py`
- Create: `runtime/sources/integrity.py`
- Create: `runtime/sources/official_samples.py`
- Create: `runtime/sources/parsers/__init__.py`
- Create: `runtime/sources/parsers/ielts_org_academic_2023.py`
- Modify: `runtime/cli.py`
- Create: `tests/runtime/test_official_catalog.py`
- Create: `tests/runtime/test_official_downloader.py`
- Create: `tests/runtime/test_official_indexer.py`
- Create: `tests/runtime/test_private_material_guards.py`
- Create: `docs/materials-policy.md`

- [ ] Define a static, hash-locked catalog named `ielts-org-academic-samples-2023-v1`. Include the seven official PDFs (Listening tasks/answer sheet, Academic Reading tasks/answer sheet, Academic Writing tasks, Speaking tasks, and examiner-commented Writing responses), eight Listening MP3s, and three Speaking MP3s verified from the IELTS Academic official sample page. Each asset records exact full URL, byte count, SHA-256, media type, stable asset ID, role, and private relative path. The catalog's usage block must state personal/non-commercial use, credit required, no redistribution, and no modification.

- [ ] Make the 18 exact URLs—not a broad domain wildcard—the effective allowlist. Require HTTPS, default port, host exactly `ielts.org`, path under `/cdn/`, and no credentials/query/fragment/redirect. Explicitly reject Inspera, Amazon S3, British Council, and IDP candidates.

- [ ] Write failing tests with a local fake downloader for catalog duplicates, host/URL allowlisting, redirect rejection, PDF/MP3 magic, expected bytes and SHA-256, per-file/pack size limits, atomic `.part` download, no silent overwrite, same-hash idempotency, changed-hash quarantine, interrupted cleanup, and manifest reproducibility. Network is forbidden in unit tests.

- [ ] Implement synchronization to `private-materials/official/ielts-org-academic-samples-2023-v1/`. Stream each file while hashing, cap PDFs at 10 MiB, MP3s at 20 MiB, and the pack at 100 MiB; trust only catalog filenames; require `%PDF-` or valid MP3 magic; atomically rename only after complete integrity validation. Write an atomic `pack.manifest.json` with retrieval time, tool version, final URL, response content type, observed bytes/hash, Last-Modified, integrity status, role, and private-personal-use note.

- [ ] Implement a conservative SHA-bound static page-range index in `data/generated/ielts-org-academic-samples-2023-v1/bank.v1.json`: eight Listening tasks, thirteen Academic Reading tasks, five Academic Writing prompts, and Speaking Parts 1–3. Render whole official PDF pages and original MP3s without modifying or extracting them. Use `self_review`/`coach_review` unless a future private parser reliably validates an answer key; never invent an answer. Every official exercise is `private_only: true`, `copyright_status: "official_sample"`, and `difficulty: "unspecified"`.

- [ ] Add:

```text
python -m runtime sync official-samples [--refresh]
```

The command prints a local summary with downloaded/reused/changed counts and never prints or stores public sharing links in the app. `--refresh` revalidates the same locked hashes; an upstream change is quarantined and fails until a reviewed v2 catalog is committed.

- [ ] Run unit tests, then run one real synchronization using the bundled Python. Verify every downloaded file and generated bank are ignored by Git, and manually inspect the manifest without staging private paths.

- [ ] Commit only source metadata, importer code, and tests:

```powershell
git add data/source-catalogs data/schemas runtime/sources runtime/cli.py tests/runtime/test_official_catalog.py tests/runtime/test_official_downloader.py tests/runtime/test_official_indexer.py tests/runtime/test_private_material_guards.py docs/materials-policy.md
git commit -m "feat: sync official IELTS samples privately"
```

## Task 6: Expose the localhost API and protect answers/resources

**Files:**

- Create: `runtime/http_server.py`
- Modify: `runtime/cli.py`
- Create: `tests/runtime/test_http_api.py`

- [ ] Write failing ephemeral-port HTTP tests for health, exercise filters/detail, resource streaming and single-range `206/416`, first submission `201`, idempotent replay `200`, attempt lookup/list, progress, `400/404/413/415`, and static file fallback.

- [ ] Add security tests: reject non-local Host, validate browser Origin on POST, set `Cache-Control: no-store` on API responses, set a self-only CSP, cap JSON at 1 MiB, and recursively assert that pre-submission exercise JSON contains no `exact_key`, accepted answers, answer-resource paths, filesystem paths, or provenance URLs.

- [ ] Implement `ThreadingHTTPServer` adapters over `runtime.service`; keep domain behavior HTTP-independent. Serve only `127.0.0.1`, do not enable CORS, and accept only server-generated resource URLs.

- [ ] Add:

```text
python -m runtime serve [--port 8765] [--no-browser]
```

- [ ] Run the focused suite and a health smoke test on an ephemeral port.

- [ ] Commit:

```powershell
git add runtime/http_server.py runtime/cli.py tests/runtime/test_http_api.py
git commit -m "feat: expose private localhost practice API"
```

## Task 7: Build the local TypeScript practice interface

**Files:**

- Create: `app/package.json`
- Create: `app/package-lock.json`
- Create: `app/tsconfig.json`
- Create: `app/index.html`
- Create: `app/styles.css`
- Create: `app/src/types.ts`
- Create: `app/src/api.ts`
- Create: `app/src/filters.ts`
- Create: `app/src/timer.ts`
- Create: `app/src/attempt.ts`
- Create: `app/src/ui/catalog.ts`
- Create: `app/src/ui/practice.ts`
- Create: `app/src/ui/review.ts`
- Create: `app/src/main.ts`
- Create: `app/tests/filters.test.mjs`
- Create: `app/tests/timer.test.mjs`
- Create: `app/tests/attempt.test.mjs`
- Modify: `runtime/http_server.py`

- [ ] Before frontend work, read and apply the `frontend-design` skill. Choose a calm editorial study-desk visual system with high contrast, readable long-form typography, visible keyboard focus, and a responsive single-column practice mode; avoid generic dashboard cards and decorative gradients that compete with questions.

- [ ] Configure strict ES2022 TypeScript with only `typescript` as a pinned devDependency and no runtime npm dependencies. `npm run check` must execute `tsc --noEmit`; `npm test` must build testable modules then use `node --test`.

- [ ] Write failing pure-module tests: Academic filters include `shared`; timer state is deterministic and never auto-submits at zero; attempt payloads preserve long text/multi-choice and include one stable client UUID for retries.

- [ ] Implement three explicit UI states:
  - Catalog: Academic default, four-skill/part/pack filters, copyright/source badges, local availability.
  - Practice: instructions/content blocks, local PDF/image/audio resources, generic answer sheet, start control, visible countdown, manual submit.
  - Review: submitted answers, deterministic item feedback or `需 Codex 教练复盘`, and a permanent `练习反馈，不是官方成绩预测` notice.

- [ ] Ensure all controls are labeled, focus is visible, color is not the sole status signal, timers use `aria-live` sparingly, long text survives narrow mobile view, and no local Windows path or external URL enters the DOM.

- [ ] Run:

```powershell
npm --prefix app ci
npm --prefix app run check
npm --prefix app test
```

- [ ] Serve the synthetic bank and inspect desktop plus narrow/mobile layout in a real browser. Submit one Listening and one Writing attempt and confirm Review renders both modes.

- [ ] Commit source and lockfile, not `dist` or `node_modules`:

```powershell
git add app runtime/http_server.py
git commit -m "feat: add local four-skill practice interface"
```

## Task 8: Add a one-command Windows launcher

**Files:**

- Create: `start.ps1`
- Create: `tests/runtime/test_launcher_contract.py`
- Modify: `README.md`

- [ ] Write a source-contract test that asserts the launcher accepts `-PythonExe`, next respects `IELTS_WORKBENCH_PYTHON`, rejects WindowsApps aliases, verifies Python 3.10+, builds only when `app/dist` is absent/stale, and invokes `-m runtime serve`.

- [ ] Implement `start.ps1`. Use `npm --prefix app ci` only when `node_modules` is absent; always use the lockfile; permit offline startup when a current `dist` already exists. Never download official content automatically during startup.

- [ ] Document:

```powershell
.\start.ps1 -PythonExe 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
```

and the optional, explicit official synchronization command.

- [ ] Run the launcher with `-NoBrowser` support forwarded to the runtime, poll `/api/v1/health`, then terminate the test process cleanly.

- [ ] Commit:

```powershell
git add start.ps1 README.md tests/runtime/test_launcher_contract.py
git commit -m "feat: add verified Windows launcher"
```

## Task 9: Create the reusable Codex IELTS Skill

**Files:**

- Create through scaffold: `.agents/skills/ielts-workbench/SKILL.md`
- Create through scaffold: `.agents/skills/ielts-workbench/agents/openai.yaml`
- Create: `.agents/skills/ielts-workbench/references/academic-format.md`
- Create: `.agents/skills/ielts-workbench/references/task-types.md`
- Create: `.agents/skills/ielts-workbench/references/writing.md`
- Create: `.agents/skills/ielts-workbench/references/speaking.md`
- Create: `.agents/skills/ielts-workbench/references/reading.md`
- Create: `.agents/skills/ielts-workbench/references/listening.md`
- Create: `.agents/skills/ielts-workbench/references/vocabulary.md`
- Create: `.agents/skills/ielts-workbench/references/study-loop.md`
- Create: `.agents/skills/ielts-workbench/references/progress-contract.md`
- Create: `.agents/skills/ielts-workbench/references/content-boundaries.md`
- Create: `tests/test_skill_structure.py`
- Create: `tests/test_skill_references.py`
- Create: `tests/test_skill_forbidden_dependencies.py`
- Create: `tests/skill_forward_cases.md`

- [ ] Read `C:\Users\Administrator\.codex\skills\.system\skill-creator\references\openai_yaml.md` fully before generating metadata. Scaffold with the official initializer, not a hand-made directory:

```powershell
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' 'C:\Users\Administrator\.codex\skills\.system\skill-creator\scripts\init_skill.py' ielts-workbench --path '.agents\skills' --resources references
```

- [ ] Write failing tests for valid two-field frontmatter (`name`, `description`), sub-500-line SKILL body, all referenced files existing one level deep, default Academic/Chinese behavior, stable runtime read-only commands, and absence of Claude plugin/MCP/hosted-service/macOS audio dependencies.

- [ ] Implement the concise router. Route listening, reading, writing, speaking, vocabulary, planning, and progress intents to the matching reference; default to simplified Chinese explanations while preserving English task text and learner writing. Read progress with `python -m runtime report --json` and recent evidence with `python -m runtime attempts list --json ...`; never append the history directly.

- [ ] Adapt MIT-licensed ideas with attribution. Preserve these evidence boundaries:
  - No original prompt: Writing Task Achievement is provisional/unscored.
  - Transcript only: do not claim pronunciation was assessed.
  - No passage/audio/answer key: do not invent evidence or an official answer.
  - No private pack: clearly use the synthetic demo.
  - All scores are practice feedback, not official predictions.

- [ ] Generate `agents/openai.yaml` with only `interface.display_name`, `interface.short_description`, and a `default_prompt` that explicitly invokes `$ielts-workbench`; add no MCP dependencies.

- [ ] Run:

```powershell
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' 'C:\Users\Administrator\.codex\skills\.system\skill-creator\scripts\quick_validate.py' '.agents\skills\ielts-workbench'
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -m unittest tests.test_skill_structure tests.test_skill_references tests.test_skill_forbidden_dependencies -v
```

- [ ] Run the documented forward cases for a new learner, a learner with history, missing/corrupt runtime data, Writing without prompt, Speaking transcript only, and “开始听力真题” without an official pack.

- [ ] Commit:

```powershell
git add .agents/skills/ielts-workbench tests/test_skill_structure.py tests/test_skill_references.py tests/test_skill_forbidden_dependencies.py tests/skill_forward_cases.md THIRD_PARTY_NOTICES.md licenses
git commit -m "feat: add reusable IELTS coaching skill"
```

## Task 10: Run private integration, browser QA, and handoff audit

**Files:**

- Modify: `README.md`
- Create: `docs/verification/milestone-1.md`

- [ ] Run the complete deterministic suite:

```powershell
$env:IELTS_WORKBENCH_PYTHON='C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
& $env:IELTS_WORKBENCH_PYTHON -m unittest discover -s tests -p 'test_*.py' -v
npm --prefix app ci
npm --prefix app run check
npm --prefix app test
& $env:IELTS_WORKBENCH_PYTHON -m runtime validate
& $env:IELTS_WORKBENCH_PYTHON -m runtime report --json
```

- [ ] Run `python -m runtime sync official-samples` against the official allowlist. Verify manifest hashes and that at least one usable source-backed exercise shell appears for Listening, Reading, Writing, and Speaking. If a file changed upstream, retain both local versions and record the observed hash; do not loosen validation to force success.

- [ ] Start the app and perform a browser pass: filter each skill, open local PDF/audio resources, complete a timed synthetic Listening attempt, save a Writing response, reload, inspect both attempts, and confirm progress. Check desktop and narrow viewport.

- [ ] Perform the privacy audit:

```powershell
git status --short --ignored
git ls-files private-materials data/generated data/history app/dist app/node_modules
git grep -n -I -e 'ielts.org/cdn' -e 'accepted.*official' -- ':!data/source-catalogs/*' ':!docs/*'
```

Expected: private files appear only as ignored; `git ls-files` returns only intentional `.gitkeep` entries; no official question/answer content is tracked.

- [ ] Record exact commands, pass counts, synchronized pack ID, hashes-only summary, browser observations, limitations, and the fact that no remote repository was created or pushed in `docs/verification/milestone-1.md`.

- [ ] Ask two independent forward-test agents to exercise the Skill without implementation hints: one as a brand-new learner and one with stored four-skill history. Fix any high-confidence routing or evidence-boundary defect and rerun affected tests.

- [ ] Final commit:

```powershell
git add README.md docs/verification/milestone-1.md
git commit -m "docs: verify IELTS workbench milestone one"
```

- [ ] Confirm `git status --short` is clean. Report local commits and runnable paths; do not create or push a GitHub remote unless the user separately asks.
