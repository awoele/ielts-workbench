# Local IELTS Workbench

A private, reusable IELTS Academic study system for Windows. It combines a local four-skill practice site, append-only progress history, an official-sample synchronizer, and a Codex coaching Skill.

## Content boundary

The code, schemas, synthetic examples, and original documentation in this repository are reusable under the MIT License. IELTS PDFs, audio, question text, answer material, generated official indexes, and learner history are **not** part of the repository. They stay in Git-ignored local directories for personal, non-commercial study.

This project is not affiliated with or endorsed by IELTS, the British Council, IDP, or Cambridge University Press. “IELTS” is used only to describe exam preparation compatibility. Practice feedback is not an official score prediction.

## Planned local workflow

```powershell
# Synchronize the fixed, hash-locked official sample pack explicitly.
& $env:IELTS_WORKBENCH_PYTHON -m runtime sync official-samples

# Start the private site on 127.0.0.1.
.\start.ps1
```

A fresh clone remains usable with the committed, clearly labeled synthetic four-skill pack. Official synchronization is optional and never runs automatically.

See [the design](docs/superpowers/specs/2026-07-22-local-ielts-workbench-design.md), [the Milestone 1 plan](docs/superpowers/plans/2026-07-22-local-ielts-workbench-m1.md), and [third-party notices](THIRD_PARTY_NOTICES.md).

