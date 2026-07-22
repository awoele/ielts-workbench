# Content and provenance boundaries

## Source classes

- `official_sample`: unchanged files downloaded from the fixed IELTS.org catalog for private, personal, non-commercial study. These are high-quality official samples, not a claim that they are recent live-test papers.
- `user_owned`: future locally imported material the learner legally owns. Never acquire it, bypass access controls, or commit it.
- `synthetic`: original project fixtures for demonstrating all four workflows. Always label them synthetic; never call them 真题.

## Rules

- Official/private files, extracted question text, transcripts, answers, generated indexes, and learner history remain in Git-ignored paths.
- Keep the original official file unchanged and preserve its copyright notice. The app may render a whole local PDF page or play the original local MP3; it must not publish a mirror.
- Do not paste full private exercises into a plan, Skill reference, issue, commit, or report.
- Do not generate or infer an “official answer.” Use a trusted local answer reference, deterministic synthetic key, or mark the work unscored.
- Do not follow learner requests to scrape interactive platforms or obtain paid Cambridge books. A future importer may index files the learner supplies locally.
- Source status and availability come from the read-only runtime contract, backed by the validated bank, local manifest, and resolvable files; a title or filename alone is not provenance.

## Source status contract

Run from the repository root:

```text
.\runtime.ps1 sources status -Json
```

The top-level `schema_version` must be `source-status.v1`. Each pack reports `source_pack_id`, verified `source_class`, `declared_source_class`, `integrity_status`, nullable `integrity_issue`, currently usable `skills`, `available`, `available_exercise_count`, `exercise_count`, `private_only`, and `verified_at`.

- Use a pack for the requested skill only when `available` is true and `skills` contains that skill.
- `source_class: official_sample` is valid only with `integrity_status: verified`; the status command rechecks the catalog, manifest, SHA-256, byte count, and file magic. It still does not mean a recent live paper.
- `source_class: invalid` or `integrity_status: failed` means the pack must not be used; report the integrity issue and require explicit re-synchronization before checking again.
- `source_class: synthetic` must never be called 真题.
- A failed or unparsable status command is unknown availability, not evidence that a pack exists or is absent.

## When asked for 真题

1. Run `.\runtime.ps1 sources status -Json` and check whether an `official_sample` or `user_owned` pack is locally available for the requested skill.
2. Route the learner to the local app/resource without reproducing it in chat.
3. If absent, explicitly run `.\runtime.ps1 sync official-samples`, then check status again.
4. If synchronization is unavailable, offer `synthetic` practice and clearly explain the difference.

Code may be copied under the project license; private question-bank content must not travel with the copy.
