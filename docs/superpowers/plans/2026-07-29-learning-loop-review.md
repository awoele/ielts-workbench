# Learning Loop Review Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build phase 2 of the approved learning-loop architecture so an unfinished session, submitted attempt, mistake, vocabulary/expression card, queue entry, coach recommendation, and Today task connect through one device-private Review workflow.

**Architecture:** Keep the existing cloud Attempt contract unchanged and add a client-side canonical model plus adapters over `PracticeIndexItem`, device records, vocabulary cards, legacy favorites, and the phase-1 router. Device-private stores own unfinished sessions, queue order, mistake notes, card schedules, and review events; Review and Today consume those stores through pure selectors, while cloud progress remains compact evidence only.

**Tech Stack:** React 19, TypeScript 5.9, Zod 4, browser `localStorage`, Vitest/Testing Library, Playwright, Vite, Cloudflare Worker/Sites.

## Global Constraints

- Start from completed phase 1. Consume its `AppRoute` discriminated union, `resolveAppRoute(input)`, `navigate(to)`, `practicePath(contentId)`, `/review` shell, and `/practice/:contentId` deep links; do not restore query-string practice routing.
- Primary navigation remains exactly `今日 / 练习 / 复盘 / 资料库`; Settings remains secondary.
- Cloud scope does not expand: only the existing compact Attempt summary is synchronized. Raw answers, drafts, local files, Saved/Queue relations, Review items, notes, Review Events, and unfinished Study Sessions stay on the current device.
- Never copy private official prompts, transcripts, answer keys, learner answers, or local file contents into a Review item, test fixture, log, Git, or build artifact. Persist result evidence only for repository-authored `synthetic` practice.
- Assessment copy remains `练习反馈`; do not claim an official score or guaranteed band.
- `SavedItem`, `QueueItem`, and `TodayTask` remain separate. Phase 2 reads legacy favorites through an adapter but leaves destructive Saved migration to phase 3.
- Recall intervals are exactly 1, 3, 7, 14, and 30 days. `again` resets successful recalls to zero and is due in 10 minutes. A new mistake is due next day; a correct redo completes it; another incorrect redo is due next day.
- Today returns at most three tasks in this exact priority: active local Session, due Review, first Queue item, evidence-backed coach recommendation, synthetic diagnostic. A cloud failure never fabricates a weakness.
- Preserve corrupt/unreadable local blobs without clearing or overwriting them. Practice submission still succeeds when local persistence fails and shows an actionable warning.
- Keep existing typography tokens and editorial layout rules; 1440 px desktop and 390–430 px mobile must have no horizontal overflow.

---

### Task 1: Canonical learning-loop model and legacy adapters

**Files:**
- Create: `web/src/client/study-loop/model.ts`
- Create: `web/src/client/study-loop/adapters.ts`
- Create: `web/tests/client/study-loop-model.test.ts`

**Interfaces:**
- Consumes: phase-1 `practicePath(contentId: string): string`, `PracticeIndexItem`, `DevicePracticeRecord`, `VocabularyCard`, and legacy favorite IDs.
- Produces: `ContentItem`, `ContentRef`, `StudySession`, `AttemptSummary`, `ReviewSource`, `ReviewItem`, `ReviewEvent`, `SavedItem`, `QueueItem`, and `TodayTask`.
- Produces: `adaptPracticeIndexItem(item, state): ContentItem`, `adaptDeviceAttempt(record): AttemptSummary`, `adaptVocabularyCard(card): VocabularyReviewItem | ExpressionReviewItem`, and `adaptFavoriteIds(ids): SavedItem[]`.

- [ ] **Step 1: Write the failing adapter tests**

```ts
it("keeps saved, queued, and Today as separate relations", () => {
  const content = adaptPracticeIndexItem(directIndexItem, {
    savedIds: new Set([directIndexItem.id]),
    queuedIds: new Set([directIndexItem.id]),
  });
  expect(content).toMatchObject({
    id: "direct:original-reading-pocket-wetlands-v1",
    kind: "exercise",
    saved: true,
    queued: true,
    href: "/practice/direct%3Aoriginal-reading-pocket-wetlands-v1",
  });
  expect(adaptFavoriteIds([content.id])).toEqual([
    { contentId: content.id, savedAt: null },
  ]);
});

it("never puts learner answers into an Attempt summary", () => {
  const summary = adaptDeviceAttempt(deviceRecord({ answers: { q1: "A" } }));
  expect(summary).not.toHaveProperty("answers");
  expect(JSON.stringify(summary)).not.toContain("\"A\"");
});
```

- [ ] **Step 2: Run the focused test and verify red**

Run: `npm --prefix web run test:client -- study-loop-model`

Expected: FAIL because `study-loop/model.ts` and `study-loop/adapters.ts` do not exist.

- [ ] **Step 3: Add the canonical discriminated unions and adapters**

```ts
export type ContentKind =
  | "exercise"
  | "editorial"
  | "external"
  | "user-material";
export type Capability =
  | "answer-sheet"
  | "ai-review"
  | "notebook"
  | "source-viewer"
  | "vocabulary-extractor"
  | "editorial-generator";

export interface ContentRef {
  contentId: string;
  kind: ContentKind;
  title: string;
  href: string;
}

export interface ContentItem extends ContentRef {
  sourceLabel: string;
  skills: readonly ("listening" | "reading" | "writing" | "speaking")[];
  difficulty: string | null;
  estimatedMinutes: number | null;
  capabilities: readonly Capability[];
  saved: boolean;
  queued: boolean;
}

export type ReviewSource =
  | { kind: "attempt-question"; attemptId: string; contentId: string; questionId: string; questionNumber: number; taskType: string | null }
  | { kind: "material"; materialId: string }
  | { kind: "manual" }
  | { kind: "editorial-paragraph"; articleSlug: string; paragraphId: string };

export type ReviewItem =
  | MistakeReviewItem
  | VocabularyReviewItem
  | ExpressionReviewItem
  | FeedbackReviewItem;

export interface SavedItem { contentId: string; savedAt: string | null }
export interface QueueItem { id: string; contentId: string; enqueuedAt: string; position: number }
export interface TodayTask {
  id: string;
  kind: "resume-session" | "due-review" | "queue" | "coach" | "diagnostic";
  priority: 1 | 2 | 3 | 4 | 5;
  title: string;
  actionLabel: "继续" | "开始" | `复习 ${number} 项`;
  href: string;
  sourceIds: readonly string[];
}
```

Map `direct` and `official` index rows to `exercise`, `website` to `external`, use `practicePath(item.id)` for every exercise href, and derive capabilities without copying prompt content. A `sentence` or `phrase` vocabulary card adapts to `expression`; a `word` adapts to `vocabulary`.

- [ ] **Step 4: Run the focused tests and typecheck**

Run: `npm --prefix web run test:client -- study-loop-model && npm --prefix web run typecheck`

Expected: PASS; adapters expose no `answers`, `draft`, `promptText`, or file payload field.

- [ ] **Step 5: Commit the model boundary**

```bash
git add web/src/client/study-loop/model.ts web/src/client/study-loop/adapters.ts web/tests/client/study-loop-model.test.ts
git commit -m "feat: define learning loop adapters"
```

### Task 2: Device-private Study Session and Queue stores

**Files:**
- Create: `web/src/client/study-loop/session-store.ts`
- Create: `web/src/client/study-loop/queue-store.ts`
- Create: `web/tests/client/study-session-store.test.ts`
- Create: `web/tests/client/study-queue-store.test.ts`

**Interfaces:**
- Produces: `createStudySessionStore(storage?, clock?): StudySessionStore` with `listActive()`, `getByContentId(contentId)`, `start(content)`, `saveProgress(sessionId, patch)`, `complete(sessionId)`, and `clearCompleted()`.
- Produces: `createQueueStore(storage?, clock?): QueueStore` with `list()`, `enqueue(contentId)`, `remove(contentId)`, and `dequeueFirst()`.
- Storage keys: `ielts-workbench.study-sessions.v1` and `ielts-workbench.study-queue.v1`.

- [ ] **Step 1: Write failing persistence and privacy tests**

```ts
it("keeps an unfinished answer-rich session on one storage instance only", () => {
  const first = createStudySessionStore(firstStorage, fixedClock);
  const second = createStudySessionStore(secondStorage, fixedClock);
  const session = first.start(contentRef);
  first.saveProgress(session.id, {
    answers: { q1: "NOT_GIVEN" },
    position: { questionId: "q1", elapsedSeconds: 90, readingPercent: null },
  });
  expect(first.listActive()).toHaveLength(1);
  expect(second.listActive()).toEqual([]);
});

it("deduplicates queue relations and preserves insertion order", () => {
  const queue = createQueueStore(storage, fixedClock);
  queue.enqueue("direct:first");
  queue.enqueue("direct:second");
  queue.enqueue("direct:first");
  expect(queue.list().map((item) => item.contentId)).toEqual([
    "direct:first",
    "direct:second",
  ]);
});
```

Also seed invalid JSON and valid envelopes containing unknown secret-like fields; assert every mutator throws a typed read error and the original string remains byte-for-byte unchanged.

- [ ] **Step 2: Run the focused tests and verify red**

Run: `npm --prefix web run test:client -- study-session-store study-queue-store`

Expected: FAIL because both stores are missing.

- [ ] **Step 3: Implement strict versioned stores**

```ts
export interface StudySessionStore {
  listActive(): StudySession[];
  getByContentId(contentId: string): StudySession | null;
  start(content: ContentRef): StudySession;
  saveProgress(
    sessionId: string,
    patch: Pick<StudySession, "answers" | "notes" | "position">,
  ): StudySession;
  complete(sessionId: string): StudySession;
  clearCompleted(): void;
}

export interface QueueStore {
  list(): QueueItem[];
  enqueue(contentId: string): QueueItem;
  remove(contentId: string): QueueItem[];
  dequeueFirst(): QueueItem | null;
}
```

Use strict Zod envelopes, UUID-backed IDs, injected ISO clocks in tests, stable integer `position`, atomic parse-before-write, and `removeItem` only for the store's own key. Do not add an API client, Worker route, D1 migration, sync event, or cloud fallback.

- [ ] **Step 4: Run store tests and typecheck**

Run: `npm --prefix web run test:client -- study-session-store study-queue-store && npm --prefix web run typecheck`

Expected: PASS, including corrupt-storage preservation and device isolation.

- [ ] **Step 5: Commit the local stores**

```bash
git add web/src/client/study-loop/session-store.ts web/src/client/study-loop/queue-store.ts web/tests/client/study-session-store.test.ts web/tests/client/study-queue-store.test.ts
git commit -m "feat: persist local sessions and study queue"
```

### Task 3: Vocabulary due schedule, source pointers, and Review Events

**Files:**
- Modify: `web/src/client/vocabulary/workspace.ts`
- Modify: `web/src/client/pages/VocabularyPage.tsx`
- Modify: `web/tests/client/vocabulary-workspace.test.ts`
- Modify: `web/tests/client/vocabulary-page.test.tsx`

**Interfaces:**
- Changes `VocabularyCard` to include `source: ReviewSource`, `successful_reviews: number`, and `due_at: string`.
- Produces: `VocabularyReviewOutcome = "again" | "remembered"`, `VocabularyReviewEvent`, `nextVocabularyDueAt(outcome, successfulReviews, reviewedAt)`, and `listDueVocabularyCards(workspace, now)`.
- Changes: `reviewCard(cardId, outcome, reviewedAt?): VocabularyWorkspace` and appends exactly one immutable Review Event.
- Migrates: legacy `vocabulary-workspace.v1` into `vocabulary-workspace.v2` without removing or rewriting the legacy key.

- [ ] **Step 1: Replace state-only tests with failing schedule tests**

```ts
it("uses the approved remembered intervals and again delay", () => {
  const now = "2026-07-29T08:00:00.000Z";
  expect(nextVocabularyDueAt("remembered", 0, now)).toBe("2026-07-30T08:00:00.000Z");
  expect(nextVocabularyDueAt("remembered", 1, now)).toBe("2026-08-01T08:00:00.000Z");
  expect(nextVocabularyDueAt("again", 4, now)).toBe("2026-07-29T08:10:00.000Z");
});

it("migrates cards with material or manual source pointers without deleting v1", () => {
  storage.setItem(LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY, legacyWorkspaceJson);
  const migrated = createVocabularyWorkspaceStore(storage).load();
  expect(migrated.schema_version).toBe("vocabulary-workspace.v2");
  expect(migrated.cards[0]).toMatchObject({ successful_reviews: 0, source: { kind: "material" } });
  expect(storage.getItem(LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY)).toBe(legacyWorkspaceJson);
});
```

- [ ] **Step 2: Run the focused tests and verify red**

Run: `npm --prefix web run test:client -- vocabulary-workspace vocabulary-page`

Expected: FAIL because v1 cards have no due time, source pointer, or events.

- [ ] **Step 3: Implement v2 migration and scheduling**

```ts
export const VOCABULARY_RECALL_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

export function nextVocabularyDueAt(
  outcome: VocabularyReviewOutcome,
  successfulReviews: number,
  reviewedAt: string,
): string {
  const milliseconds = outcome === "again"
    ? 10 * 60 * 1_000
    : VOCABULARY_RECALL_INTERVAL_DAYS[
        Math.min(successfulReviews, VOCABULARY_RECALL_INTERVAL_DAYS.length - 1)
      ] * 24 * 60 * 60 * 1_000;
  return new Date(Date.parse(reviewedAt) + milliseconds).toISOString();
}
```

On `remembered`, increment `successful_reviews`, set state `known`, and calculate from the pre-increment count. On `again`, reset successes to zero and set state `learning`. New cards are due immediately. Keep at most 5,000 newest events and never include material text in an event.

Change the page's two buttons to call `reviewCard(id, "again")` and `reviewCard(id, "remembered")`; order the default deck by `due_at`, exclude future cards, show `本次到期已完成` when empty, and put paste/import/manual management under one secondary `<details>` section.

- [ ] **Step 4: Run vocabulary regression and typecheck**

Run: `npm --prefix web run test:client -- vocabulary-workspace vocabulary-page && npm --prefix web run typecheck`

Expected: PASS; one click creates one event, future cards disappear from the due deck, and legacy cards remain available.

- [ ] **Step 5: Commit vocabulary scheduling**

```bash
git add web/src/client/vocabulary/workspace.ts web/src/client/pages/VocabularyPage.tsx web/tests/client/vocabulary-workspace.test.ts web/tests/client/vocabulary-page.test.tsx
git commit -m "feat: schedule vocabulary review events"
```

### Task 4: Mistake store and Practice-result bridge

**Files:**
- Create: `web/src/client/review/review-store.ts`
- Create: `web/src/client/review/practice-result-bridge.ts`
- Create: `web/tests/client/review-store.test.ts`
- Create: `web/tests/client/practice-result-bridge.test.ts`

**Interfaces:**
- Produces: `createReviewStore(storage?, clock?): ReviewStore` with `listMistakes()`, `getMistake(id)`, `upsertMistakes(items)`, `updateMistakeNotes(id, notes)`, and `recordMistakeRedo(id, correct, reviewedAt?)`.
- Produces: `mistakesFromSubmission(practiceSet, submission, reviewedAt): MistakeReviewItem[]` and `cardInputFromResult(result, attemptId, contentId, capture): VocabularyCardInput`.
- Storage key: `ielts-workbench.review-items.v1`.

- [ ] **Step 1: Write failing bridge, idempotency, due-date, and privacy tests**

```ts
it("creates one next-day mistake per incorrect synthetic result", () => {
  const items = mistakesFromSubmission(practiceSet, submission, "2026-07-29T08:00:00.000Z");
  expect(items.map((item) => item.id)).toEqual(["mistake:attempt-01:wetlands-q02"]);
  expect(items[0]).toMatchObject({
    dueAt: "2026-07-30T08:00:00.000Z",
    source: { kind: "attempt-question", attemptId: "attempt-01", questionId: "wetlands-q02" },
  });
  expect(items[0]).not.toHaveProperty("learnerResponse");
});

it("completes a correct redo and reschedules an incorrect redo", () => {
  expect(store.recordMistakeRedo(id, true, now)).toMatchObject({ status: "completed", dueAt: null });
  expect(store.recordMistakeRedo(otherId, false, now)).toMatchObject({ status: "scheduled", dueAt: tomorrow });
});
```

Assert a second `upsertMistakes` call with the same deterministic ID neither duplicates nor erases learner-authored `errorType`/`improvementAction`. Assert serialized storage contains no raw learner response, full answers map, draft, file payload, or access token.

- [ ] **Step 2: Run focused tests and verify red**

Run: `npm --prefix web run test:client -- review-store practice-result-bridge`

Expected: FAIL because the review modules do not exist.

- [ ] **Step 3: Implement the strict mistake lifecycle and capture adapter**

```ts
export interface ReviewStore {
  listMistakes(): MistakeReviewItem[];
  getMistake(id: string): MistakeReviewItem | null;
  upsertMistakes(items: readonly MistakeReviewItem[]): MistakeReviewItem[];
  updateMistakeNotes(
    id: string,
    notes: { errorType: string; improvementAction: string },
  ): MistakeReviewItem;
  recordMistakeRedo(id: string, correct: boolean, reviewedAt?: string): MistakeReviewItem;
}
```

`mistakesFromSubmission` must require `practiceSet.source_class === "synthetic"`, filter `is_correct === false`, copy only the repository-authored prompt/explanation/evidence/expected answer fields needed for later review, and deliberately omit `learner_response`. `cardInputFromResult` stores the selected target plus an `attempt-question` pointer; it does not infer a meaning or call Gemini.

- [ ] **Step 4: Run bridge/store tests and typecheck**

Run: `npm --prefix web run test:client -- review-store practice-result-bridge && npm --prefix web run typecheck`

Expected: PASS, including exact next-day behavior and storage privacy assertions.

- [ ] **Step 5: Commit the Review persistence boundary**

```bash
git add web/src/client/review/review-store.ts web/src/client/review/practice-result-bridge.ts web/tests/client/review-store.test.ts web/tests/client/practice-result-bridge.test.ts
git commit -m "feat: bridge practice results into review"
```

### Task 5: Shared Attempt history hook and deep Review routes

**Files:**
- Create: `web/src/client/review/useAttemptHistory.ts`
- Modify: `web/src/client/pages/review/ReviewSectionNav.tsx` (created in phase 1)
- Modify: `web/src/client/pages/review/ReviewIndexPage.tsx` (created in phase 1)
- Create: `web/src/client/pages/review/ReviewMistakesPage.tsx`
- Create: `web/src/client/pages/review/ReviewHistoryPage.tsx`
- Create: `web/src/client/pages/review/AttemptReviewPage.tsx`
- Modify: `web/src/client/pages/ProgressPage.tsx`
- Modify: `web/src/client/app/router.ts`
- Modify: `web/src/client/App.tsx`
- Modify: `web/tests/client/navigation.test.tsx`
- Modify: `web/tests/client/progress-page.test.tsx`
- Create: `web/tests/client/review-pages.test.tsx`

**Interfaces:**
- Extends phase-1 `AppRoute` with `{ id: "review-mistakes"; pathname: "/review/mistakes"; primaryPath: "/review"; params: {}; searchParams: URLSearchParams }` and `{ id: "review-history-attempt"; pathname: string; primaryPath: "/review"; params: { attemptId: string }; searchParams: URLSearchParams }`.
- Produces: `attemptReviewPath(attemptId: string): string`.
- Produces: `useAttemptHistory(options?): AttemptHistoryState` with merged `records`, compact `cloudProgress`, `syncState`, `notice`, `cacheWritable`, `retry()`, and local-cache clear actions.
- `ProgressPage.tsx` becomes a compatibility re-export of `ReviewHistoryPage`; it must not retain a second data pipeline or JSX tree.

- [ ] **Step 1: Add failing route and page tests**

```ts
expect(resolveAppRoute("/review/mistakes").route.id).toBe("review-mistakes");
expect(resolveAppRoute("/review/history/attempt%3Aone").route).toMatchObject({
  id: "review-history-attempt",
  params: { attemptId: "attempt:one" },
  primaryPath: "/review",
});
expect(attemptReviewPath("attempt:one")).toBe("/review/history/attempt%3Aone");
```

Render history, click an attempt title, assert navigation to its exact attempt route. On the detail page, assert local answers appear only when the device record has them; for cloud-only data assert `此设备没有保存作答原文` while score and per-question correctness remain visible.

- [ ] **Step 2: Run route/history tests and verify red**

Run: `npm --prefix web run test:client -- navigation progress-page review-pages`

Expected: FAIL because the new route IDs, shared hook, and Review pages are absent.

- [ ] **Step 3: Extract the existing Progress pipeline into one hook**

```ts
export interface AttemptHistoryState {
  records: readonly DevicePracticeRecord[];
  cloudProgress: ProgressResponse | null;
  syncState: "loading" | "cloud" | "offline" | "error";
  notice: string | null;
  cacheWritable: boolean;
  retry(): void;
  requestClear(): void;
  cancelClear(): void;
  confirmClear(): void;
}
```

Move, without changing, the current local/cloud merge rules, 1,000-record truncation copy, answer-rich local precedence, online retry, and clear confirmation behavior from `ProgressPage.tsx`. `ReviewHistoryPage` consumes the hook and turns each attempt title into a native link to `attemptReviewPath(record.attempt_id)`.

- [ ] **Step 4: Extend ReviewSectionNav and route dispatch**

Extend phase-1 `ReviewSectionNav` with a native `/review/mistakes` link while retaining `/review`, `/review/vocabulary`, and `/review/history`; it marks the matching section current and does not add another `<h1>`. `App.tsx` dispatches every `route.id`; `review-history-attempt` passes the decoded `attemptId` prop. `ReviewIndexPage` shows due review items only, `ReviewMistakesPage` shows scheduled mistakes plus notes/redo actions, existing `VocabularyPage` renders at `/review/vocabulary`, and `AttemptReviewPage` joins the shared history record with local mistake evidence.

- [ ] **Step 5: Run route, page, accessibility, and type tests**

Run: `npm --prefix web run test:client -- navigation progress-page review-pages accessibility && npm --prefix web run typecheck`

Expected: PASS; refreshing every Review subroute preserves the subroute, and no page duplicates Progress fetch/merge logic.

- [ ] **Step 6: Commit the Review route group**

```bash
git add web/src/client/review/useAttemptHistory.ts web/src/client/pages/review web/src/client/pages/ProgressPage.tsx web/src/client/app/router.ts web/src/client/App.tsx web/tests/client/navigation.test.tsx web/tests/client/progress-page.test.tsx web/tests/client/review-pages.test.tsx
git commit -m "feat: add deep review workspace"
```

### Task 6: Persist Practice Sessions and expose result-to-Review actions

**Files:**
- Modify: `web/src/client/pages/practice/PracticeSession.tsx` (created in phase 1)
- Modify: `web/src/client/pages/practice/PracticeResult.tsx` (created in phase 1)
- Modify: `web/src/client/pages/PracticePage.tsx`
- Modify: `web/tests/client/practice-page.test.tsx`
- Create: `web/tests/client/practice-result.test.tsx`

**Interfaces:**
- `PracticeSession` consumes `PracticeSetDetail`, initial answers, `onAnswersChange`, and `onSubmit`; it does not own catalog discovery.
- `PracticeResult` consumes `PracticeSetDetail`, `PracticeSubmissionResponse`, `ReviewStore`, `VocabularyWorkspaceStore`, and navigation callbacks.
- `PracticePage({ contentId }: { readonly contentId: string | null })` starts/resumes by exact phase-1 `contentId`, writes answer progress to `StudySessionStore`, completes the Session after a successful submission, and keeps the submitted Attempt valid when either local store fails.

- [ ] **Step 1: Write failing resume and action-order tests**

```ts
it("resumes the exact local session and removes it only after submit succeeds", async () => {
  seedSession({ contentId: "direct:original-reading-pocket-wetlands-v1", answers: { "wetlands-q01": "A" } });
  window.history.replaceState(null, "", practicePath("direct:original-reading-pocket-wetlands-v1"));
  render(<PracticePage />);
  expect(await screen.findByLabelText("第 1 题答案")).toHaveValue("A");
  await submitSuccessfully();
  expect(sessionStore.listActive()).toEqual([]);
});

it("orders the result actions and bridges only on explicit action", async () => {
  render(<PracticeResult {...props} />);
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "复盘错题", "摘录词句", "完成本次复盘", "立即重做", "返回资料库",
  ]);
  await user.click(screen.getByRole("button", { name: "复盘错题" }));
  expect(reviewStore.listMistakes()).toHaveLength(1);
  expect(navigate).toHaveBeenCalledWith(attemptReviewPath("attempt-01"));
});
```

- [ ] **Step 2: Run practice tests and verify red**

Run: `npm --prefix web run test:client -- practice-page practice-result`

Expected: FAIL because the Session and Result components do not exist and the current result offers only restart/back.

- [ ] **Step 3: Extract the two focused components and wire persistence**

On open, call `getByContentId(contentId) ?? start(contentRef)` and initialize answers from that Session. On every answer edit, keep React state authoritative and attempt `saveProgress`; if storage throws, keep answering enabled and show `本机草稿未保存，请保持本页开启。`. After the server submission resolves, save the existing `DevicePracticeRecord`, mark the Study Session complete, and render `PracticeResult` even if either local write fails.

`复盘错题` calls `mistakesFromSubmission` and idempotent `upsertMistakes`, then navigates to the exact Attempt. `摘录词句` reveals a compact form with `word | phrase | sentence`, selected text, and source question; submit uses `cardInputFromResult`. `完成本次复盘` navigates to `/`. `立即重做` resets the active form. `返回资料库` navigates to `/library/practice`.

- [ ] **Step 4: Test degraded storage explicitly**

Add a throwing Storage implementation and assert: the submit API is called once, the result remains visible, the Attempt response is not retried, no Review item is claimed saved, and the warning names the failed local action.

Run: `npm --prefix web run test:client -- practice-page practice-result device-records`

Expected: PASS.

- [ ] **Step 5: Run typecheck and commit**

Run: `npm --prefix web run typecheck`

Expected: PASS.

```bash
git add web/src/client/pages/practice web/src/client/pages/PracticePage.tsx web/tests/client/practice-page.test.tsx web/tests/client/practice-result.test.tsx
git commit -m "feat: connect practice sessions to review"
```

### Task 7: Today priority planner and Queue entry points

**Files:**
- Create: `web/src/client/study-loop/today-planner.ts`
- Create: `web/src/client/study-loop/useTodayPlan.ts`
- Modify: `web/src/client/pages/TodayPage.tsx`
- Modify: `web/src/client/components/LibraryPracticeBrowser.tsx` (created in phase 1)
- Modify: `web/src/client/pages/practice/PracticeLanding.tsx` (created in phase 1)
- Create: `web/tests/client/today-planner.test.ts`
- Modify: `web/tests/client/pages.test.tsx`
- Modify: `web/tests/client/practice-question-browser.test.tsx`

**Interfaces:**
- Produces: `buildTodayTasks(input: TodayPlanInput): TodayTask[]` and `dueReviewPath(reviewIds: readonly string[]): string`.
- Produces: `useTodayPlan()` that reads local Session, due mistakes/cards, Queue, adapted content, and `ProgressResponse.coach.next_session`; local sources render before the cloud request settles.
- Queue UI calls only `QueueStore.enqueue/remove`; Save UI continues using legacy favorites through `SavedItem` adapters until phase 3.

- [ ] **Step 1: Write the full priority table as failing pure tests**

```ts
expect(buildTodayTasks(allSources).map((task) => task.kind)).toEqual([
  "resume-session",
  "due-review",
  "queue",
]);
expect(buildTodayTasks({ ...allSources, sessions: [], dueReviewItems: [] })[0]?.kind).toBe("queue");
expect(buildTodayTasks({ ...allSources, sessions: [], dueReviewItems: [], queue: [] })[0]?.kind).toBe("coach");
expect(buildTodayTasks({ ...allSources, sessions: [], dueReviewItems: [], queue: [], coach: null })[0]?.kind).toBe("diagnostic");
expect(buildTodayTasks(allSources)).toHaveLength(3);
```

Assert the resume href is `practicePath(session.content.contentId)`, queue opens its exact content, coach maps `practice_id` to `direct:<practice_id>`, and due review uses repeated encoded `item` parameters sorted by due time and ID.

- [ ] **Step 2: Run Today tests and verify red**

Run: `npm --prefix web run test:client -- today-planner pages practice-question-browser`

Expected: FAIL because Today still selects a fixed synthetic item and Queue actions do not exist.

- [ ] **Step 3: Implement the pure planner**

```ts
export function buildTodayTasks(input: TodayPlanInput): TodayTask[] {
  return [
    newestActiveSessionTask(input.sessions),
    dueReviewTask(input.dueReviewItems, input.now),
    firstQueueTask(input.queue, input.contentById),
    coachTask(input.coach),
    diagnosticTask(input.diagnostic),
  ].filter((task): task is TodayTask => task !== null).slice(0, 3);
}
```

The due selector uses `Date.parse(item.dueAt) <= Date.parse(now)`, excludes completed mistakes, and groups all currently due items into one 5–10 minute task. The planner never reads cloud history itself and never derives a weakness from missing cloud evidence.

- [ ] **Step 4: Integrate Today and Queue UI**

Replace the fixed recommendation with one primary task and at most two secondary rows; each is a native href intercepted by the router and retains its exact deep link. While cloud progress loads or fails, keep local Session/Review/Queue tasks visible. Show a quiet retry only when no local or diagnostic task can be produced.

Add `稍后练` / `已加入稍后练` beside the existing Save action in `LibraryPracticeBrowser`, and show the first Queue item plus resume action in Practice landing. Do not mutate favorites when queueing and do not queue when saving.

- [ ] **Step 5: Run Today, queue, navigation, and type tests**

Run: `npm --prefix web run test:client -- today-planner pages practice-question-browser navigation && npm --prefix web run typecheck`

Expected: PASS; completing a due review then returning to Today removes that item and exposes the next priority.

- [ ] **Step 6: Commit Today orchestration**

```bash
git add web/src/client/study-loop/today-planner.ts web/src/client/study-loop/useTodayPlan.ts web/src/client/pages/TodayPage.tsx web/src/client/components/LibraryPracticeBrowser.tsx web/src/client/pages/practice/PracticeLanding.tsx web/src/client/pages/PracticePage.tsx web/tests/client/today-planner.test.ts web/tests/client/pages.test.tsx web/tests/client/practice-question-browser.test.tsx
git commit -m "feat: prioritize the complete Today loop"
```

### Task 8: Review styling, browser acceptance, and release-grade regression

**Files:**
- Create: `web/src/client/styles/review.css`
- Modify: `web/src/client/main.tsx`
- Modify: `web/src/client/styles/progress.css`
- Modify: `web/src/client/styles/vocabulary.css`
- Create: `web/tests/e2e/learning-loop.spec.ts`
- Modify: `web/tests/client/accessibility.test.tsx`

**Interfaces:**
- Produces: one responsive Review subnavigation and typographic list system shared by due, mistakes, vocabulary, and history.
- Produces: browser proof of the exact loop `queue -> Today -> practice -> result -> mistake/card -> Review -> Today` using repository-authored synthetic fixtures only.

- [ ] **Step 1: Add failing accessibility and browser assertions**

The browser test authenticates with the existing E2E fixture, queues the direct synthetic Reading item, verifies Today opens its exact `/practice/:contentId` route, submits one incorrect answer, creates the mistake and one expression card, opens `/review/history/:attemptId`, completes the card recall, and verifies Today no longer repeats the completed due item. Run the same key screens at 1440×900 and 390×844 and assert `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.

Run: `npm --prefix web run test:e2e -- learning-loop`

Expected: FAIL until Review styles and the complete wiring exist.

- [ ] **Step 2: Add the responsive Review styles**

Import `review.css` after shared component styles. Use the existing spacing, typography, border, focus, and button tokens; keep one visible `<h1>` and one primary action per screen. At `max-width: 640px`, make Review subnavigation horizontally scrollable within its own region, never the page, and stack attempt evidence without fixed widths.

- [ ] **Step 3: Run the complete local quality gate**

Run these commands separately so a failure is attributable:

```bash
npm --prefix web run test:client
npm --prefix web run test:worker
npm --prefix web run typecheck
npm --prefix web run build
npm --prefix web run audit:dist
npm --prefix web run test:e2e -- learning-loop
git diff --check
```

Expected: all tests pass; production build and artifact audit exit 0; no private/official binary or learner answer enters `web/dist`; desktop and mobile have no horizontal overflow.

- [ ] **Step 4: Perform authenticated local smoke checks**

At `http://127.0.0.1:4188`, verify `/review`, `/review/mistakes`, `/review/vocabulary`, `/review/history`, one encoded `/review/history/:attemptId`, and one encoded `/practice/:contentId`. Disable network after loading: local Session, due Review, and Queue tasks remain on Today while coach copy explicitly says cloud evidence is unavailable. Block localStorage: practice submission still reaches the result and names each unsaved local artifact without claiming recovery.

- [ ] **Step 5: Commit the verified phase**

```bash
git add web/src/client/styles/review.css web/src/client/styles/progress.css web/src/client/styles/vocabulary.css web/src/client/main.tsx web/tests/e2e/learning-loop.spec.ts web/tests/client/accessibility.test.tsx
git commit -m "test: verify the learning review loop"
```

## Self-review

- Spec coverage: Tasks 1–2 establish distinct Content/Session/Saved/Queue/Today adapters and local stores; Tasks 3–4 implement both due schedules and result bridges; Task 5 merges history and vocabulary under deep Review routes; Task 6 joins Practice to Review; Task 7 enforces Today priority; Task 8 covers privacy, accessibility, responsive behavior, build audit, and smoke checks.
- Placeholder scan: every code-changing step names an exact file, interface, command, expected result, and concrete implementation rule.
- Type consistency: all deep practice links use phase-1 `practicePath`; all Attempt links use `attemptReviewPath`; Today consumes `ReviewItem[]`, `StudySession[]`, `QueueItem[]`, and compact `CoachNextSession` without copying content bodies.
- Privacy audit: local stores are strict, corrupt blobs are preserved, Review items omit learner responses, cloud contracts and D1 remain unchanged, and only synthetic result evidence may be persisted.
- Phase boundary: legacy favorites are adapted as `SavedItem` relations now but are not destructively migrated or conflated with Queue; external/editorial Saved migration remains phase 3.

## Execution Handoff

Execute with `superpowers:subagent-driven-development`: use a fresh implementation agent per task, run the task's focused red/green checks, then perform specification and code-quality review before the next task. The user already approved direct execution, so no additional product-choice gate is required.
