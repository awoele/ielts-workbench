# IELTS Workbench

A private, reusable IELTS Academic study system for desktop and mobile. The
cloud site combines an original answerable practice bank, compact cross-device
history, evidence-based next practice, AI review, vocabulary extraction, and a
Codex coaching Skill. The original Windows runtime remains available for local
materials and offline study.

Open the private site at
[ielts.awoelexuan.com](https://ielts.awoelexuan.com/).

## Content boundary

The code, schemas, synthetic examples, and original documentation in this repository are reusable under the MIT License. IELTS PDFs, audio, question text, answer material, generated official indexes, and learner history are **not** part of the repository. They stay in Git-ignored local directories for personal, non-commercial study.

This project is not affiliated with or endorsed by IELTS, the British Council, IDP, or Cambridge University Press. “IELTS” is used only to describe exam preparation compatibility. Practice feedback is not an official score prediction.

## What is ready

- 29 source-backed official IELTS sample exercises: Listening 8, Academic Reading 13, Academic Writing 5, and Speaking 3.
- Four original `synthetic` exercises so a clean clone can test every workflow before downloading private material.
- Local PDF/audio access, four-skill filters, timed answer sheets, deterministic marking where a trusted key exists, append-only attempts, and progress summaries.
- Repository-scoped `$ielts-workbench` coaching for practice choice, error review, Writing/Speaking evidence, vocabulary, and study planning.
- One private cloud attempt ledger shared by authenticated computers and phones,
  with local offline fallback and idempotent recovery of older browser records.
- A compact study coach on the Progress page: conclusion, exact evidence, at
  most three corrections, and one next session. It never invents an official
  score or a weakness from missing evidence.
- Gemini-only Writing/Speaking review and vocabulary extraction. Requests are
  processed without provider-side interaction storage; the credential remains
  a server-only Worker secret and is never sent to the browser.
- Optional cloud evidence for the local Skill through
  `IELTS_CLOUD_URL` and `IELTS_CLOUD_READ_TOKEN`; any cloud failure falls back
  to local append-only history.

## Run locally

```powershell
# Start the private site on http://127.0.0.1:8765/.
.\start.ps1

# On a fresh copy, synchronize the fixed official pack explicitly.
.\runtime.ps1 sync official-samples

# Read-only checks used by the coaching Skill.
.\runtime.ps1 sources status -Json
.\runtime.ps1 report -Json
```

Both PowerShell launchers resolve Python in this order: `-PythonExe`, `IELTS_WORKBENCH_PYTHON`, the bundled Codex Python, then a usable non-WindowsApps `python` or `python3`. Official synchronization is optional and never runs automatically. The current local workspace already has the verified pack. Run `.\runtime.ps1 sync official-samples` again to reuse and revalidate the local files; add `-Refresh` only to re-fetch the same locked versions.

From a new Codex task opened in this repository, invoke `$ielts-workbench` or ask naturally in Chinese, for example `复盘我最近一次阅读`.

## Run the cloud app locally

```powershell
cd web
npm run dev -- --host 127.0.0.1 --port 4188
```

Then open `http://127.0.0.1:4188/`. Local secrets and D1 state remain ignored
by Git. Copy `web/.dev.vars.example` to the ignored `web/.dev.vars`, keep the
existing authentication values, and set `GEMINI_API_KEY` there to enable AI
review and vocabulary extraction locally. Production uses the same name as a
Sites server secret; never put the value in Wrangler `vars`, browser code, or
Git.

## Verify

```powershell
.\runtime.ps1 validate -Json
npm --prefix app run check
npm --prefix app test
npm --prefix web run typecheck
npm --prefix web test
npm --prefix web run build:sites

# Full Python test suite (using the bundled runtime on this machine).
& 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -m unittest discover -s tests -t . -p 'test_*.py' -v
```

See [the verification report](docs/verification/milestone-1.md), [materials policy](docs/materials-policy.md), [the design](docs/superpowers/specs/2026-07-22-local-ielts-workbench-design.md), [the Milestone 1 plan](docs/superpowers/plans/2026-07-22-local-ielts-workbench-m1.md), and [third-party notices](THIRD_PARTY_NOTICES.md).
