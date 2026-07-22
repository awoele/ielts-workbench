# IELTS materials policy

This project separates reusable MIT-licensed code from copyrighted study material. The repository never includes official IELTS PDFs, audio, extracted questions, official answer keys, learner answers, or a generated official bank.

## Included official source pack

The first private pack uses 18 fixed files linked by the [official IELTS Academic sample page](https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test): seven PDFs, eight Listening recordings, and three Speaking recordings. The committed source catalog records the exact URL, byte count, SHA-256, media type, role, and private path for each file.

The catalog was verified on 22 July 2026. Its files remain IELTS copyright material. The local synchronizer applies the conservative conditions recorded in the catalog: personal, non-commercial study; IELTS credit; no redistribution; and no modification. See the [IELTS copyright and trade mark statement](https://ielts.org/legal/ielts-copyright-and-trade-mark-statement) for the publisher's current terms.

## Synchronization boundary

- Synchronization is an explicit user action. Starting the practice app never downloads material.
- Only the 18 exact HTTPS URLs in the committed catalog are accepted. A domain wildcard is not used.
- Redirects, query strings, fragments, credentials, non-default hosts, and paths outside `ielts.org/cdn/` are rejected.
- Each response must match its locked byte count, SHA-256, media type, and PDF or MP3 file signature before it becomes usable.
- A changed local or upstream file is quarantined. The synchronizer does not silently overwrite it or weaken the catalog lock.
- PDFs are capped at 10 MiB each, MP3 files at 20 MiB each, and the complete pack at 100 MiB.

Verified files are stored under `private-materials/official/ielts-org-academic-samples-2023-v1/`. The derived page-range index is stored under `data/generated/ielts-org-academic-samples-2023-v1/`. Both locations are ignored by Git.

## Indexing boundary

The importer creates only a SHA-bound page-range index. It does not extract or copy official task wording into the generated JSON. The practice app opens the original local PDF pages and MP3 files. Objective answers are not inferred: Listening and Reading use self-review, while Writing and Speaking use coaching review.

The index covers eight Listening sample tasks, thirteen Academic Reading sample tasks, five Academic Writing prompts, and Speaking Parts 1–3. Any practice feedback is local study feedback, not an official IELTS band prediction.

## Sources intentionally excluded

The synchronizer does not scrape or mirror IELTS Inspera exercises, British Council or IDP interactive tests, Amazon S3 legacy links, third-party question banks, or paid Cambridge books. A later owned-book importer may process files the learner lawfully acquires, but it must not download paid content, bypass DRM, or place those files in Git.

The project license covers only project code and original synthetic fixtures. It does not grant rights to official or user-supplied material.

The cloud practice API includes one repository-authored Academic Reading mini set labelled `ORIGINAL PRACTICE`. Its passage, questions, deterministic key, explanations, and evidence notes are original project fixtures under the repository license. They are never described as official questions or a band-scoring instrument. Public pre-submit responses omit the key and review fields; learner submissions and history remain in the browser's device-local store rather than D1.
