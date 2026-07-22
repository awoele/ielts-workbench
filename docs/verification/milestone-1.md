# Milestone 1 verification

Verified locally on 22 July 2026 in `D:\Documents\雅思`.

## Delivered state

- Runtime: Python 3.10+ standard library only; localhost API binds to `127.0.0.1`.
- Browser app: Vanilla TypeScript ES2022; no runtime npm dependency, CDN, analytics, remote font, or external link.
- Packs: one committed synthetic four-skill fixture and one Git-ignored official private pack.
- Catalog: 33 exercises total — 4 synthetic plus 29 source-backed official samples.
- Official private files: 18 verified assets, 23,208,848 bytes — 7 PDFs, 8 Listening MP3s, and 3 Speaking MP3s.
- Official exercise index: Listening 8, Academic Reading 13, Academic Writing 5, Speaking 3.
- Skill: `.agents/skills/ielts-workbench`, with ten progressive-disclosure references and no MCP/cloud dependency.

## Command evidence

### Official synchronization

First local synchronization:

```json
{"pack_id":"ielts-org-academic-samples-2023-v1","downloaded":18,"reused":0,"changed":0,"total_bytes":23208848}
```

Second synchronization:

```json
{"pack_id":"ielts-org-academic-samples-2023-v1","downloaded":0,"reused":18,"changed":0,"total_bytes":23208848}
```

The manifest reports 18 `verified` assets. The generated official bank contains 29 exercises and validates together with the synthetic pack:

```json
{"schema_version":"validation.v1","pack_count":2,"exercise_count":33,"skills":["listening","reading","speaking","writing"],"valid":true}
```

The read-only source contract confirms both packs are usable. The official private pack reports `source_class: official_sample`, `integrity_status: verified`, all four skills, `available: true`, and `29/29` available exercises; the synthetic pack reports `4/4`. The command rechecks the locked catalog and manifest plus every official file's magic, byte count, and SHA-256 without modifying local material. A same-size one-byte tamper regression is rejected as `source_class: invalid`, `integrity_status: failed`, with zero usable exercises; resource delivery independently rejects a manifest hash mismatch.

### Automated tests

```text
Python unittest: 87 passed in 10.418s
TypeScript check: passed
Node tests: 5 passed, 0 failed
Skill quick_validate.py: Skill is valid
```

The Python suite covers schema validation, Windows/Chinese paths, traversal, manifest and live SHA-256 guards, deterministic marking, append-only/idempotent history, corrupt-history warnings, reports, CLI and source-status contracts, the UTF-8 Python-resolving PowerShell wrapper, HTTP security/ranges, launcher contract, official catalog/downloader/indexer, Git boundaries, and Skill structure/evidence rules.

### Launcher smoke

`start.ps1` was launched without `-PythonExe` on port 8878, proving the bundled-Python fallback works while skipping the unusable WindowsApps alias. `/api/v1/health` returned two packs and 33 exercises. The server and wrapper processes were then stopped cleanly, and the port was verified clear.

The standalone `.\runtime.ps1 report -Json`, `.\runtime.ps1 sources status -Json`, and `.\runtime.ps1 validate -Json` commands all completed with exit code 0 without an explicit Python path. An independent fresh-learner replay passed both previously failing cases: empty history was reported without inventing a weakness, and a Listening request correctly selected the available `official_sample` pack without calling it a recent live paper.

## Browser QA

- Desktop catalog rendered all four skills and the privacy/source labels.
- Synthetic Listening completed end to end: start timer, enter four answers, save locally, and render deterministic `4 / 4` review.
- The synthetic browser-test history (644 bytes) was deleted afterward; the learner report returned zero attempts.
- At 390 × 844, the catalog had no horizontal overflow (`documentWidth` 375 within `innerWidth` 390).
- The official catalog rendered 33 entries. “Official sample — Form completion” opened its local PDF at page 3 and exposed its local MP3 through the protected resource API.
- Browser console warning/error scan returned no entries.

## Privacy and ownership

- `private-materials/official/**`, `data/generated/**`, `data/history/**`, `app/dist/**`, and `app/node_modules/**` are ignored.
- Official question text, PDFs, MP3s, generated official indexes, and learner answers are not tracked by Git.
- No GitHub remote was created and nothing was pushed. GitHub CLI authentication was used only to read pinned MIT license/source metadata.

## Conservative limitations

- The private pack contains high-quality official IELTS **sample tasks**. It is not labeled as a recent live-test leak or a set of paid Cambridge authentic examination papers.
- Milestone 1 keeps official files unchanged and indexes whole PDF page ranges. Official Listening/Reading submissions use self-review rather than automatic answer extraction; no answer is guessed.
- Writing and Speaking are saved for Codex coaching. Transcript-only Speaking review does not claim pronunciation assessment.
- Paid Cambridge book ingestion remains a later, local-only importer for files the learner lawfully acquires; no downloader or DRM bypass is included.
