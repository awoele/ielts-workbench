# Local IELTS Workbench Design

## Outcome

Build a reusable, private IELTS Academic study system for Windows. Codex provides coaching, planning, marking, and review; a local web app provides exam-style practice; official sample materials and later user-owned books remain in a Git-ignored private library.

## Fixed decisions

- Default to IELTS Academic while keeping the schema ready for General Training.
- Run locally for one learner. Do not add accounts, cloud sync, public sharing, payments, or collaboration.
- Keep the runtime usable offline after material synchronization.
- Keep copyrighted PDFs, images, audio, transcripts, and extracted question text out of Git.
- License original project code under MIT and preserve notices for reused MIT components.
- Do not copy GPL application code into the MIT core. Add an import boundary later if IELTS Atlas interoperability is useful.
- Treat every AI score as practice feedback, never an official score prediction.

## Considered approaches

### Skill only

Fast to install and strong for feedback, but weak for timed practice, audio playback, answer sheets, and browsing a real question bank.

### Website only

Strong test-taking experience, but weaker at personalized planning, cross-session diagnosis, document feedback, and conversational review.

### Hybrid local workbench

Use a Codex Skill as the learning orchestrator and a local web app as the practice surface. Share a versioned local data model. This is the selected approach because either side can be replaced without losing the private library or learning history.

## Architecture

### `.agents/skills/ielts-workbench/`

A repository-scoped Codex-native skill in the path Codex discovers from the project root, with concise routing instructions and references for Writing, Speaking, Reading, Listening, vocabulary, study planning, mock sessions, and progress review. It adapts the reusable MIT ideas from `OleksiiDotsenko/english-exam-coach` and selected Chinese report patterns from `Jobo16/ielts-all-in-one-skills`. It must not depend on Claude plugin variables, IELTS Buddy MCP, or any hosted service.

### `app/`

A local TypeScript web app for bank browsing and practice. The first milestone supports section filters, source metadata, timed sessions, local audio/PDF access, a generic answer sheet, attempt submission, and review. It reads normalized JSON and writes attempts through a small local API.

### `runtime/`

A Python standard-library service and CLI. It serves the app, resolves private material paths, records attempts as append-only JSONL, builds progress summaries, and exposes import/synchronization commands. Use the bundled Codex Python on this machine during development; keep compatibility with Python 3.10+.

### `private-materials/`

A Git-ignored local library containing downloaded official sample PDFs/audio and future user-owned Cambridge materials. Each source pack has a provenance manifest with title, publisher, source URL, retrieval date, SHA-256, local filenames, allowed use note, and parser version.

### `data/`

Versioned, non-copyrighted schemas and synthetic test fixtures. Runtime-generated normalized banks and learner history live under Git-ignored subdirectories.

## Question-bank model

Every exercise records:

- stable exercise and source-pack identifiers;
- exam variant, skill, part, task type, difficulty, timing, and question count;
- local references to a PDF page range, image, transcript, or audio file;
- answer fields and marking mode;
- provenance and import version;
- copyright status and a `private_only` flag.

Official content stays in the private source pack. Tests committed to Git use synthetic passages, questions, audio stubs, and answers.

## Material strategy

The initial private pack uses freely available official IELTS Academic sample materials from IELTS.org. Synchronization is an explicit user action and stores files locally with checksums. The repository may contain the importer and source metadata, but not downloaded or extracted copyrighted content.

British Council and IDP interactive familiarisation tests are not scraped or mirrored. Future Cambridge book support imports files the learner legally owns; it does not bypass DRM or download paid content.

## Data flow

1. Run the source synchronizer.
2. Download only allowlisted official files into `private-materials/`.
3. Verify content type, size, and SHA-256; write provenance metadata.
4. Extract or index exercises into a Git-ignored normalized bank.
5. Launch the local service and app.
6. Submit attempts to append-only learner history.
7. Let the Codex Skill read normalized attempts, diagnose weak task types, and generate the next practice action.

## Failure handling

- Refuse non-HTTPS or non-allowlisted download hosts.
- Never overwrite a changed local source file silently; retain both versions and update provenance.
- Mark partially parsed exercises as unavailable instead of inventing questions or answers.
- Preserve attempts if report generation fails; reports are always regenerable.
- If audio or PDF rendering is unavailable, expose the original local file and record the limitation.
- If AI marking lacks enough evidence, return an unscored review with explicit missing inputs.

## Validation

- Validate the Codex Skill with `quick_validate.py` and independent forward tests.
- Unit-test schemas, path safety, checksums, append-only logging, scoring, and report generation.
- Test the app against a synthetic four-skill bank.
- Run a private integration test against synchronized official samples without committing outputs.
- Run Windows-specific tests for path handling, UTF-8 Chinese text, timezone conversion, local audio launch, and browser startup.
- Verify that `git status` never shows downloaded official material or learner records.

## Milestones

### Milestone 1: reusable private foundation

Deliver the Codex Skill, local runtime, normalized schema, synthetic four-skill demo bank, official-sample synchronizer, private-library safeguards, and a minimal local practice app. Import and expose at least one official Academic sample exercise from each of Listening, Reading, Writing, and Speaking when the official files are available.

### Milestone 2: richer exam interaction

Add task-specific widgets, automated objective marking, better PDF/audio navigation, Windows TTS/STT, writing DOCX feedback, and progress visualizations.

### Milestone 3: owned-book ingestion

Add a guided importer for legally owned Cambridge books and audio, duplicate detection, manual correction tools, and full mock assembly. Do not automate acquisition of paid materials.

## Milestone 1 success criteria

- One command starts the private local workbench.
- Codex can route a learner to all four skills and review stored attempts.
- The browser can filter exercises, start a timer, open local media, accept answers, and save an attempt.
- Official files can be synchronized for personal use without entering Git.
- A fresh clone works with synthetic fixtures even when no private materials exist.
- Original code, copied notices, and private material boundaries are auditable.
