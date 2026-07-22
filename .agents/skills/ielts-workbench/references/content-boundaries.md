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
- Source status and availability come from the local manifest; a title or filename alone is not provenance.

## When asked for 真题

1. Check whether an `official_sample` or `user_owned` pack is locally available.
2. Route the learner to the local app/resource without reproducing it in chat.
3. If absent, offer explicit synchronization of the fixed free official sample catalog.
4. If synchronization is unavailable, offer `synthetic` practice and clearly explain the difference.

Code may be copied under the project license; private question-bank content must not travel with the copy.
