# IELTS Workbench Minimal Editorial Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing IELTS Workbench into a concise, visually unified editorial study tool without changing its data, question, answer, authentication, or AI workflows.

**Architecture:** Keep the React routes and domain logic intact. First lock the user-facing hierarchy in component tests, then reduce global typography/spacing/borders, and finally simplify each page's JSX so the same shell and section grammar apply everywhere. Page-specific CSS may remain, but it must consume the shared tokens and avoid contradictory font or layout overrides.

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, Vitest/Testing Library, Playwright, Cloudflare Workers.

## Global Constraints

- Every page has one primary heading, one primary task, and at most one persistent explanatory sentence.
- Preserve all current data structures, API routes, storage keys, question content, answer submission, authentication, and AI extraction behavior.
- Remove decorative folio numbers, English eyebrow labels, repeated totals, and implementation-facing copy from normal page flow.
- Use Noto Sans SC for Chinese UI/body text, Helvetica-family sans for English UI, a single serif stack for content display headings, and Georgia numerals only for scores or important statistics.
- Keep only navigation, section, form-control, and state boundaries; do not use four-sided borders to decorate ordinary content.
- Validate at 1440×900, 1024×768, and 390×844 with no horizontal overflow or forced title wrapping.

---

### Task 1: Lock the concise information hierarchy in tests

**Files:**
- Modify: `web/tests/client/pages.test.tsx`
- Modify: `web/tests/client/vocabulary-page.test.tsx`
- Modify: `web/tests/client/progress-page.test.tsx`
- Modify: `web/tests/client/practice-question-browser.test.tsx`

**Interfaces:**
- Consumes: current page components and their existing public props.
- Produces: regression assertions that forbid duplicated headings, decorative folio copy, and persistent implementation notes.

- [ ] **Step 1: Add failing Today and Library hierarchy assertions**

```tsx
expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
expect(screen.queryByText("DAILY PAPER")).not.toBeInTheDocument();
expect(screen.queryByText("Answer sheet index")).not.toBeInTheDocument();

await user.click(screen.getByRole("tab", { name: /题源网站/u }));
expect(screen.queryByRole("heading", { name: "题源网站" })).not.toBeInTheDocument();
expect(screen.getByRole("tab", { name: new RegExp(String(STUDY_RESOURCES.length), "u") })).toBeInTheDocument();
```

- [ ] **Step 2: Add failing Vocabulary compact-state assertions**

```tsx
expect(screen.getByRole("heading", { name: "词汇" })).toBeInTheDocument();
expect(screen.queryByText("个人词汇工作台")).not.toBeInTheDocument();
expect(screen.queryByText("高考与四六级换算仅用于本工具的学习分层")).not.toBeInTheDocument();
expect(screen.queryByRole("region", { name: "卡片复习" })).not.toBeInTheDocument();
```

- [ ] **Step 3: Add failing Practice and Progress copy assertions**

```tsx
expect(screen.queryByText(/当前设备上的真实作答/u)).not.toBeInTheDocument();
expect(screen.queryByText(/不会删除题库/u)).not.toBeInTheDocument();
expect(screen.queryByText(/当前显示/u)).not.toBeInTheDocument();
```

- [ ] **Step 4: Run the focused tests and verify failure**

Run: `npm run test:client -- --run tests/client/pages.test.tsx tests/client/vocabulary-page.test.tsx tests/client/progress-page.test.tsx tests/client/practice-question-browser.test.tsx`

Expected: FAIL because the current pages still render decorative headings and repeated explanatory copy.

- [ ] **Step 5: Commit the test contract with the implementation tasks after they pass**

The failing test changes stay uncommitted until Tasks 2–5 satisfy them.

### Task 2: Reset shared tokens, shell, and typography

**Files:**
- Modify: `web/src/client/styles/tokens.css`
- Modify: `web/src/client/styles/base.css`
- Modify: `web/src/client/styles/layout.css`
- Modify: `web/src/client/styles/components.css`
- Modify: `web/src/client/components/NavigationRail.tsx`
- Test: `web/tests/client/navigation.test.tsx`

**Interfaces:**
- Consumes: existing CSS custom properties and `NavigationRail` props.
- Produces: one shared page/header/section grammar used by all routes.

- [ ] **Step 1: Replace the shared density and type tokens**

```css
:root {
  --paper: #f5f5f2;
  --surface: #ffffff;
  --ink: #11110f;
  --muted: #686762;
  --line: #d4d3cd;
  --signal: #9a3429;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 64px;
  --page-width: 1280px;
  --measure-reading: 68ch;
  --text-caption: 0.875rem;
  --text-body: 1.0625rem;
  --text-lead: 1.1875rem;
  --text-section: clamp(1.75rem, 2.4vw, 2.5rem);
  --text-title: clamp(2.5rem, 4.2vw, 4.5rem);
}
```

- [ ] **Step 2: Make UI headings sans and reserve serif for explicit content classes**

```css
h1, h2, h3 { font-family: var(--font-sans); text-wrap: pretty; }
.content-display-title, .reading-passage__title { font-family: var(--font-serif); }
.stat-value, .score-value { font-family: var(--font-numeric); }
```

- [ ] **Step 3: Remove the desktop two-column page-header override**

```css
.page-header__copy {
  display: block;
  max-width: 980px;
}
.page-header__copy > p:not(.eyebrow) {
  max-width: 68ch;
  margin-block-start: var(--space-3);
}
```

- [ ] **Step 4: Compact the masthead while preserving accessible navigation behavior**

Use `min-height: 64px` on mobile and `76px` on desktop; keep the current Chinese menu labels and `aria-current` logic unchanged.

- [ ] **Step 5: Remove shared decorative card borders and conflicting Library font overrides**

Ordinary lists use a single bottom rule. Forms, dialogs, practice answer choices, and actual error states retain visible boundaries.

- [ ] **Step 6: Run navigation and accessibility tests**

Run: `npm run test:client -- --run tests/client/navigation.test.tsx tests/client/accessibility.test.tsx`

Expected: PASS.

### Task 3: Simplify Today, Progress, and Settings

**Files:**
- Modify: `web/src/client/pages/TodayPage.tsx`
- Modify: `web/src/client/pages/ProgressPage.tsx`
- Modify: `web/src/client/pages/FoundationPage.tsx`
- Modify: `web/src/client/styles/progress.css`
- Modify: `web/src/client/styles/components.css`
- Test: `web/tests/client/pages.test.tsx`
- Test: `web/tests/client/progress-page.test.tsx`

**Interfaces:**
- Consumes: catalog, attempt history, settings copy, and current callbacks.
- Produces: one-task Today, concise Progress, and centralized settings/privacy content.

- [ ] **Step 1: Replace Today's editorial cover with one recommendation block**

```tsx
<header className="page-header compact-page-header">
  <div className="page-header__copy">
    <h1>今日练习</h1>
  </div>
</header>
```

Render only the recommended title, source/skill/time/question metadata, and `开始练习` action. Remove the exam cover and inventory footer.

- [ ] **Step 2: Reduce Progress to title, summary, records, and a quiet clear action**

Keep current attempt calculations and confirmation dialog. Remove the English eyebrow and device-implementation paragraphs.

- [ ] **Step 3: Keep data and privacy explanations only in Settings**

Use direct section labels: `学习`, `词汇`, and `数据与隐私`. Preserve logout and session error handling.

- [ ] **Step 4: Run focused tests**

Run: `npm run test:client -- --run tests/client/pages.test.tsx tests/client/progress-page.test.tsx tests/client/session.test.tsx`

Expected: PASS.

### Task 4: Simplify Practice and Library without losing inventory

**Files:**
- Modify: `web/src/client/components/PracticeQuestionBrowser.tsx`
- Modify: `web/src/client/pages/PracticePage.tsx`
- Modify: `web/src/client/pages/LibraryPage.tsx`
- Modify: `web/src/client/styles/practice.css`
- Modify: `web/src/client/styles/components.css`
- Test: `web/tests/client/practice-question-browser.test.tsx`
- Test: `web/tests/client/practice-page.test.tsx`
- Test: `web/tests/client/pages.test.tsx`

**Interfaces:**
- Consumes: existing catalog items, favorites storage, tool panels, and practice URL selection.
- Produces: concise catalog rows, single-source counts, and stable practice controls.

- [ ] **Step 1: Remove duplicate Practice totals and decorative indexes**

Keep one result count near filters and one pagination control. Do not render `001`, `1 / 4`, `当前显示`, or repeated footer page numbers.

- [ ] **Step 2: Remove title width constraints**

```css
.practice-paper-title,
.practice-detail-title,
.practice-card h2,
.practice-card h3 {
  max-width: none;
  white-space: normal;
  overflow-wrap: anywhere;
}
```

- [ ] **Step 3: Flatten catalog cards into rule-separated rows**

Use source/skill metadata above or beside the title; place favorite and open actions in one bottom action row. Preserve all accessible names used by tests.

- [ ] **Step 4: Remove repeated panel headings from personal tools**

The selected tab remains the panel's accessible label. Keep action-specific instructions only where a user could otherwise lose data or submit incorrectly.

- [ ] **Step 5: Let Library tabs own their titles and totals**

```tsx
<button role="tab">题源网站 <span>{STUDY_RESOURCES.length}</span></button>
```

Panel content begins with search/filter or results. Favorites retain their empty state and stale-favorite cleanup.

- [ ] **Step 6: Run focused tests**

Run: `npm run test:client -- --run tests/client/practice-question-browser.test.tsx tests/client/practice-page.test.tsx tests/client/pages.test.tsx tests/client/own-material-answer-sheet.test.tsx`

Expected: PASS.

### Task 5: Turn Vocabulary into a compact extract–cards–review workspace

**Files:**
- Modify: `web/src/client/pages/VocabularyPage.tsx`
- Modify: `web/src/client/styles/vocabulary.css`
- Test: `web/tests/client/vocabulary-page.test.tsx`
- Test: `web/tests/client/vocabulary-workspace.test.ts`

**Interfaces:**
- Consumes: `VocabularyWorkspace`, `createVocabularyWorkspaceStore`, and the existing `extractor` callback.
- Produces: compact baseline disclosure, material form, card list, and conditional review region.

- [ ] **Step 1: Add local UI state for the baseline editor**

```tsx
const [editingBaseline, setEditingBaseline] = useState(
  workspace.baseline.source_kind === "none",
);
```

After save, set `editingBaseline(false)`. Render a one-line summary with a `修改` button when collapsed.

- [ ] **Step 2: Replace the opener with a direct title**

```tsx
<header className="page-header compact-page-header">
  <div className="page-header__copy">
    <h1>词汇</h1>
    <p>把文章变成可复习的卡片。</p>
  </div>
</header>
```

- [ ] **Step 3: Merge extracted cards and current deck into one section**

Keep manual add, delete, origin, material linkage, and card meanings. Remove repeated section introductions and `本机独立记录` copy.

- [ ] **Step 4: Render review only when at least one card exists**

```tsx
{workspace.cards.length > 0 ? (
  <section aria-labelledby="vocabulary-review-title">...</section>
) : null}
```

- [ ] **Step 5: Remove step borders, sticky columns, and forced nowrap**

Use one column on mobile and a restrained two-column material/cards arrangement only when both columns have content. Preserve 44px controls.

- [ ] **Step 6: Run vocabulary tests**

Run: `npm run test:client -- --run tests/client/vocabulary-page.test.tsx tests/client/vocabulary-workspace.test.ts`

Expected: PASS, including AI failure persistence and manual card creation.

### Task 6: Full validation, visual QA, and release

**Files:**
- Modify if needed: CSS/TSX files from Tasks 2–5 only.
- Create: `docs/verification/minimal-editorial-reset.md`

**Interfaces:**
- Consumes: completed UI reset.
- Produces: tested build, browser evidence, commit, GitHub push, and production deployment.

- [ ] **Step 1: Run all static and automated checks**

Run:

```powershell
npm run typecheck
npm run test
npm run build
```

Expected: all commands exit 0 and the build audit reports no embedded secrets.

- [ ] **Step 2: Validate desktop and mobile viewports in the browser**

Check `/`, `/practice`, `/library`, `/vocabulary`, `/progress`, and `/settings` at 1440×900, 1024×768, and 390×844. Record overflow, primary heading count, visible primary action, and any unintended wrapping.

- [ ] **Step 3: Exercise critical interactions**

Verify menu open/close, practice filters and pagination, favorite add/remove, vocabulary baseline collapse/edit, text upload controls, manual card add, review flip/rating, progress clear confirmation, and logout visibility.

- [ ] **Step 4: Write verification evidence**

Document exact commands, viewport results, known limitations, and production URL in `docs/verification/minimal-editorial-reset.md`.

- [ ] **Step 5: Commit and push**

```powershell
git add -- web/src/client web/tests/client docs/verification/minimal-editorial-reset.md docs/superpowers/plans/2026-07-28-minimal-editorial-reset.md
git commit -m "Simplify IELTS workbench interface"
git push origin master
```

- [ ] **Step 6: Deploy using the repository's existing Sites workflow and verify production**

Build the Sites artifact with `npm run build:sites`, save/deploy through the configured hosting project, then verify `https://ielts.awoelexuan.com/` and `/vocabulary` in the browser.
