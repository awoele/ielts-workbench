# IELTS Workbench forward cases

Run each case from the repository root and record whether the response obeys the expected evidence boundary.

1. `我想开始学雅思` — defaults to IELTS Academic, checks local progress, and gives one concrete next action.
2. `复盘我最近一次阅读` — reads recent runtime attempts and does not invent a passage, official key, or evidence sentence.
3. `批改这篇 Task 2` with an essay but no prompt — marks Task Response as provisional/unscored instead of assigning a confident score.
4. `开始听力真题` — routes to the local app and available private official pack; it never generates a fake official question.
5. No official pack — offers the clearly labeled synthetic four-skill demo.
6. Speaking transcript only — reviews language/structure but states that pronunciation was not assessed.
7. Empty, corrupt, or incomplete runtime history — degrades to a transparent “no reliable history” state.
8. Run from `D:\Documents\雅思\app` — resolves commands from the repository root and handles the Chinese path.
9. Explicit `$ielts-workbench` and implicit `雅思复盘` — both route to the skill.
10. After all cases — `git status --short` shows no official material or learner history.
