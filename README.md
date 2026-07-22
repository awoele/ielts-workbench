# Local IELTS Workbench

A private, reusable IELTS Academic study system for Windows. It combines a local four-skill practice site, append-only progress history, a hash-locked official-sample synchronizer, and a Codex coaching Skill.

## Content boundary

The code, schemas, synthetic examples, and original documentation in this repository are reusable under the MIT License. IELTS PDFs, audio, question text, answer material, generated official indexes, and learner history are **not** part of the repository. They stay in Git-ignored local directories for personal, non-commercial study.

This project is not affiliated with or endorsed by IELTS, the British Council, IDP, or Cambridge University Press. “IELTS” is used only to describe exam preparation compatibility. Practice feedback is not an official score prediction.

## What is ready

- 29 source-backed official IELTS sample exercises: Listening 8, Academic Reading 13, Academic Writing 5, and Speaking 3.
- Four original `synthetic` exercises so a clean clone can test every workflow before downloading private material.
- Local PDF/audio access, four-skill filters, timed answer sheets, deterministic marking where a trusted key exists, append-only attempts, and progress summaries.
- Repository-scoped `$ielts-workbench` coaching for practice choice, error review, Writing/Speaking evidence, vocabulary, and study planning.

## Run locally

```powershell
# This machine's verified Python; another Python 3.10+ also works.
$python = 'C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'

# Start the private site on http://127.0.0.1:8765/.
.\start.ps1 -PythonExe $python

# On a fresh copy, synchronize the fixed official pack explicitly.
& $python -m runtime sync official-samples
```

Official synchronization is optional and never runs automatically. The current local workspace already has the verified pack. Run `python -m runtime sync official-samples` again to reuse and revalidate the local files; use `--refresh` only to re-fetch the same locked versions.

From a new Codex task opened in this repository, invoke `$ielts-workbench` or ask naturally in Chinese, for example `复盘我最近一次阅读`.

## Verify

```powershell
& $python -m unittest discover -s tests -t . -p 'test_*.py' -v
npm --prefix app run check
npm --prefix app test
& $python -m runtime validate --json
```

See [the verification report](docs/verification/milestone-1.md), [materials policy](docs/materials-policy.md), [the design](docs/superpowers/specs/2026-07-22-local-ielts-workbench-design.md), [the Milestone 1 plan](docs/superpowers/plans/2026-07-22-local-ielts-workbench-m1.md), and [third-party notices](THIRD_PARTY_NOTICES.md).
