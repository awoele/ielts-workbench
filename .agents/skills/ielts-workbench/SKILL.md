---
name: ielts-workbench
description: "Use for private IELTS Academic study in this repository: choose local official or synthetic practice, review Listening and Reading errors, assess Writing and Speaking evidence, build vocabulary, plan study, and read progress from the local runtime. Trigger on 雅思, IELTS, 真题练习, Task 1, Task 2, speaking, listening, reading, writing, 批改, 复盘, 学习计划, or progress requests."
---

# IELTS Workbench

Operate the repository's private IELTS Academic learning loop. Default to **IELTS Academic** and explain in **简体中文**; preserve prompts, learner answers, corrected sentences, key collocations, and scoring-criterion names in English when precision benefits.

## Non-negotiable boundaries

- Call every assessment **练习反馈**, never an official score or guaranteed band prediction.
- Use only evidence available in the learner's response, local attempt, local source pack, or cited prompt. State what is missing.
- Never generate a question and call it official. When no private official pack is available, label the committed exercises `synthetic`.
- Do not reproduce private PDFs, audio, transcripts, or full official question text in reports or Git.
- Do not edit `data/history/attempts.v1.jsonl` directly. The browser/API owns submissions; this Skill uses the runtime's read-only commands.
- Read [content boundaries](references/content-boundaries.md) whenever source status, copying, importing, or “真题” is involved.

## Start every workflow

1. Find the repository root containing `runtime/`, `data/`, and `start.ps1`; run commands from that root even if the request starts in a subdirectory.
2. When progress could change the recommendation, run:

   ```text
   .\runtime.ps1 report -Json
   ```

3. For evidence from recent work, run:

   ```text
   .\runtime.ps1 attempts list -Json -Limit 20
   .\runtime.ps1 attempts list -Json -Limit 20 -Skill reading
   ```

4. When “真题”, source provenance, or local exercise choice is involved, run:

   ```text
   .\runtime.ps1 sources status -Json
   ```

   Choose a pack only when `available` is true, its `skills` include the requested skill, and its `source_class` is accurately described. An `official_sample` additionally requires `integrity_status: verified`; never use a pack with `source_class: invalid` or `integrity_status: failed`.

5. If runtime is absent, fails, or returns incomplete/corrupt data, say that reliable history or source status is unavailable and continue only with inputs visible in the conversation. Do not infer a weakness from missing data.

Read [progress contract](references/progress-contract.md) before interpreting CLI JSON.

## Route the request

| Learner intent | Read | Action |
|---|---|---|
| Start IELTS / choose today's work / plan | [academic format](references/academic-format.md), [study loop](references/study-loop.md), progress | Choose one concrete next session from current evidence; default Academic. |
| “真题” / find a local exercise | [content boundaries](references/content-boundaries.md), [task types](references/task-types.md) | Check local availability. Launch the local app; use official private material when synced, otherwise a clearly labeled synthetic demo. |
| Listening practice or review | [listening](references/listening.md), task types, recent Listening attempts | Let the local app play audio and time the exercise; review evidence and error cause afterward. |
| Reading practice or review | [reading](references/reading.md), task types, recent Reading attempts | Tie each correction to passage evidence, paraphrase, trap, and error type. |
| Writing Task 1/2 feedback | [writing](references/writing.md), task types | Require the prompt for Task Achievement/Response; otherwise leave that criterion provisional or unscored. |
| Speaking practice or transcript feedback | [speaking](references/speaking.md) | Coach content, fluency evidence, grammar, and vocabulary; never claim transcript-only pronunciation assessment. |
| Vocabulary | [vocabulary](references/vocabulary.md), recent attempts | Build active-recall items from actual errors and useful collocations. |
| Progress / weak points / next week | progress contract, study loop | Separate deterministic accuracy from coach-reviewed work; cite the attempts supporting each recommendation. |

## Response contract

Keep the output immediately usable:

1. **结论** — the one highest-value diagnosis or next action.
2. **证据** — exact attempt/question/learner-language evidence; say `证据不足` where applicable.
3. **怎么改** — at most three prioritized changes with a concrete example.
4. **下一练** — one local exercise or a 15–40 minute session, with a completion condition.

For a review, preserve the learner's meaning. Show compact before/after examples instead of replacing the whole response with an unrelated model answer. For a plan, prefer repeated practice–review–revision loops over a long resource list.

## Local actions

- Start the practice site with `./start.ps1` (PowerShell: `.\start.ps1`).
- If the learner explicitly wants the official sample pack and status shows it is absent, use `.\runtime.ps1 sync official-samples`; synchronization is explicit and never automatic. Re-run `.\runtime.ps1 sources status -Json` afterward.
- Use task-type slugs from [task types](references/task-types.md) when naming exercises or weaknesses.
- Use [study loop](references/study-loop.md) to turn a diagnosis into a repeatable schedule rather than a one-off answer.
