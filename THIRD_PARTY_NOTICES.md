# Third-party notices

Local IELTS Workbench contains modified workflow ideas and small adapted documentation portions from MIT-licensed projects. The original notices are retained in `licenses/`. No upstream application is vendored wholesale.

## English Exam Coach

- Source: https://github.com/OleksiiDotsenko/english-exam-coach
- Fixed revision: `5439b587f5d4c1be637d5fd0d7ad0074dcf8e342`
- License: MIT; retained at `licenses/english-exam-coach-MIT.txt`
- Adapted ideas: intent routing, four-skill coaching flow, study planning, progress review, IELTS Academic format summaries, task types, and evidence-aware feedback.
- Original source areas: `plugins/english-exam-coach/skills/`, `plugins/english-exam-coach/data/`, and selected behavior from `plugins/english-exam-coach/commands/`.
- Destination: `.agents/skills/ielts-workbench/SKILL.md` and its `references/` documents.
- Modifications: rewritten as one Codex-native, local-only Skill; Claude plugin commands/variables, macOS audio commands, and upstream persistence paths are not retained.

## IELTS All-in-One Skills

- Source: https://github.com/Jobo16/ielts-all-in-one-skills
- Fixed revision: `32da781b7baffd56dfd76958ed272d65df64a67a`
- License: MIT; retained at `licenses/ielts-all-in-one-skills-MIT.txt`
- Adapted ideas: simplified-Chinese learning loop, structured error review, Writing revision format, Speaking coaching prompts, and vocabulary recall flow.
- Original source areas: `skills/ielts-buddy/workflows/` and `skills/ielts-buddy/references/`.
- Destination: `.agents/skills/ielts-workbench/SKILL.md` and its `references/` documents.
- Modifications: all hosted IELTS Buddy URLs, MCP/OAuth configuration, cloud runtime, SQLite mirror, and DOCX tooling are omitted.

## IELTS Writing Review Skills

Selected Writing review structures in IELTS All-in-One Skills retain Aaron Liang's MIT notice at `licenses/ielts-writing-review-skills-MIT.txt`.

## OpenIELTS AI

- Source: https://github.com/Shpaldik/OpenIELTS-AI
- Fixed revision inspected: `4d876f34407bd5ecfae5ae55114ced53c38c30b4`
- License: MIT; retained at `licenses/openielts-ai-MIT.txt`
- Adapted ideas/code: structured evaluator contract, Writing Task 2 / Speaking transcript / Reading mistake-review rubric configuration, evidence-first prompts, JSON-schema response shape, and a stateless provider-adapter pattern now implemented with Gemini Interactions.
- Destination: `web/src/worker/ai/gemini.ts`, `web/src/worker/ai-review/review.ts`, `web/src/worker/routes/ai-review.ts`, and the Practice page AI Review panel.
- Modifications: integrated as an authenticated Worker API, removed CLI/YAML runtime dependency, kept API keys server-side, added rate limiting and no-store responses.

## Indirect workflow sources

IELTS All-in-One Skills records several earlier MIT workflow inspirations. Its source ledger is preserved verbatim at `licenses/ielts-buddy-third-party-sources.txt` for auditability.

## Official IELTS sample material

Official files are downloaded directly from a fixed IELTS.org catalog for private, personal, non-commercial study. They are not distributed under this project's MIT License and are never committed. The synchronizer preserves original files and copyright markings. The applicable official terms are recorded in the source catalog and `docs/materials-policy.md`.
