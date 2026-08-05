# Pandaily-faithful IELTS Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use the local `ielts-workbench` and `frontend-design` skills. Execute this plan task-by-task with tests before implementation and keep each commit independently buildable.

**Goal:** Rebuild IELTS Workbench as a coherent Pandaily-like editorial learning site and replace generic placeholder photography with locally bundled, license-verified public-domain or CC0 film frames.

**Architecture:** Keep the existing router, learning data, scoring, persistence, authentication, Gemini worker, and source contracts. Add one shared editorial presentation layer (`EditorialMasthead`, `LeadMosaic`, `EditorialStoryCard`, `LatestStrip`, `SignalBand`, and `DetailShell`) and map every existing page onto either an editorial index or an editorial detail shell. All film imagery is stored locally, resolved through the existing `StudyPhoto` registry, and documented in a machine-checkable license ledger.

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, CSS, Vitest + Testing Library, Playwright, Cloudflare Worker/Pages, Sharp for deterministic WebP conversion.

## Global Constraints

- Preserve every working learning feature and route; this is a presentation and information-architecture migration, not a data rewrite.
- Desktop index width is at most 1380px; detail width is at most 1280px; mobile is a true single column with no horizontal scroll.
- Use `#ffffff` for index canvases, `#f9fafb` for detail canvases, `#111111` for ink, and `#e53935` for the single accent.
- Fraunces is reserved for English editorial display titles; Manrope/Noto Sans SC is used for Chinese and UI; IBM Plex Mono is used for numeric evidence.
- Ordinary story cards have no rounded container, fill, or shadow. Detail tools may use an 8px white panel with a light shadow.
- Do not hotlink or copy FilmGrab, Screenmusings, ShotDeck, or Flim images. They are reference links only.
- Bundle only film frames with an explicit public-domain/CC0 or user-owned license. Record exact source URL, work title, author/studio when known, license, source file, crop, and local output.
- Keep images under 350KB, strip metadata, and use descriptive alt text. Failed images retain layout through the existing fallback.
- Keep the primary navigation as 今日 / 练习 / 复盘 / 资料库; keep 设置 secondary.
- Preserve Today → Practice → Result → Review → Next Task.
- Verify 1440×900, 1024×768, 768×1024, and 390×844.

---

### Task 1: Build the licensed film-frame asset pack

**Files:**
- Modify: `web/src/client/media/study-photos.ts`
- Modify: `web/tests/client/study-photos.test.ts`
- Modify: `web/docs/photography-licenses.md`
- Add: `web/src/client/assets/photography/*.webp`
- Add: `web/scripts/prepare-film-stills.mjs`

**Contract:**

```ts
export interface StudyPhoto {
  src: string;
  alt: string;
  focalPoint: string;
  credit: string;
  sourceUrl: string;
  license: "Public domain" | "CC0 1.0";
}
```

- [ ] Add a failing test that requires every mapped asset to exist, begin with a WebP RIFF header, remain below 350KB, have a non-empty alt/credit/source/license, appear in the ledger, and never use a restricted-domain URL.
- [ ] Run `npm run test:client -- --run tests/client/study-photos.test.ts` from `web`; expect failure for the new film keys/assets.
- [ ] Add exact authoritative source records, then download only the verified source files and convert them with Sharp to 1600px-long-edge WebP, stripped metadata, quality 78–84.
- [ ] Replace the ten generic mappings with the verified film-frame mappings; preserve stable exported key names so page logic does not change.
- [ ] Delete superseded local photographs only after `rg` confirms no remaining imports.
- [ ] Run the focused test; expect pass.
- [ ] Commit: `feat: replace study photos with licensed film frames`.

---

### Task 2: Establish the shared editorial design system

**Files:**
- Modify: `web/src/client/styles/tokens.css`
- Modify: `web/src/client/styles/base.css`
- Modify: `web/src/client/styles/layout.css`
- Modify: `web/src/client/styles/components.css`
- Modify: `web/tests/client/design-system.test.tsx`
- Add: `web/src/client/components/editorial/EditorialSectionHeader.tsx`
- Add: `web/src/client/components/editorial/EditorialStoryCard.tsx`
- Add: `web/src/client/components/editorial/LeadMosaic.tsx`
- Add: `web/src/client/components/editorial/LatestStrip.tsx`
- Add: `web/src/client/components/editorial/SignalBand.tsx`
- Add: `web/src/client/components/editorial/DetailShell.tsx`
- Add: `web/tests/client/editorial-primitives.test.tsx`

**Interfaces:**

```ts
export interface EditorialStory {
  id: string;
  category: string;
  title: string;
  summary?: string;
  meta?: readonly string[];
  photo: StudyPhoto;
  href?: string;
  actionLabel?: string;
}

export interface DetailShellProps {
  eyebrow: string;
  title: string;
  dek?: string;
  meta?: readonly string[];
  media?: ReactNode;
  main: ReactNode;
  rail: ReactNode;
}
```

- [ ] Add failing component tests for semantic headings, link targets, image alt text, single accent usage, detail main/rail landmarks, and absence of card-dashboard classes.
- [ ] Run `npm run test:client -- --run tests/client/design-system.test.tsx tests/client/editorial-primitives.test.tsx`; expect failure for missing components/tokens.
- [ ] Implement the tokens and six primitives. Use whitespace and 1px neutral rules only inside content structures; do not use full-page hard dividers.
- [ ] Add shared desktop/tablet/mobile grids and `min-width: 0`/wrapping safeguards.
- [ ] Re-run focused tests; expect pass.
- [ ] Commit: `feat: add shared editorial layout system`.

---

### Task 3: Replace the shell with a dual-layer editorial masthead

**Files:**
- Modify: `web/src/client/components/AppShell.tsx`
- Modify: `web/src/client/components/NavigationRail.tsx`
- Modify: `web/src/client/styles/layout.css`
- Modify: `web/tests/client/navigation.test.tsx`
- Modify: `web/tests/client/accessibility.test.tsx`
- Modify: `web/tests/e2e/editorial-layout.spec.ts`

- [ ] Add failing tests for the masthead brand row, compact section row, active route, secondary settings access, keyboard focus, and mobile menu behavior.
- [ ] Run `npm run test:client -- --run tests/client/navigation.test.tsx tests/client/accessibility.test.tsx`; expect failure against the old rail/header structure.
- [ ] Implement the 64px brand row plus compact section navigation. Keep navigation sticky without covering anchored page content.
- [ ] Collapse to a single compact mobile masthead and menu; verify no horizontal scroll at 390px.
- [ ] Run focused tests and `npx playwright test tests/e2e/editorial-layout.spec.ts`; expect pass.
- [ ] Commit: `feat: rebuild the global editorial masthead`.

---

### Task 4: Recompose Today and Practice as editorial index pages

**Files:**
- Modify: `web/src/client/pages/TodayPage.tsx`
- Modify: `web/src/client/pages/practice/PracticeLanding.tsx`
- Modify: `web/src/client/styles/editorial.css`
- Modify: `web/src/client/styles/practice.css`
- Modify: `web/tests/client/today-page.test.tsx`
- Modify: `web/tests/client/practice-page.test.tsx`

- [ ] Add failing tests for Today’s lead mosaic, two secondary stories, latest strip, skill feed, and CTA route; add Practice tests for subject filters, featured practice, counts, and retained tool access.
- [ ] Run `npm run test:client -- --run tests/client/today-page.test.tsx tests/client/practice-page.test.tsx`; expect layout/semantic failures.
- [ ] Map current recommendation and skill data into `EditorialStory` objects; do not duplicate source-of-truth learning data.
- [ ] Render Today as lead mosaic → latest strip → four-skill feed → signal band.
- [ ] Render Practice as category lead → filter controls → practice feed → compact tools strip; ensure tools are visible without a long scroll.
- [ ] Re-run focused tests; expect pass.
- [ ] Commit: `feat: rebuild today and practice editorial indexes`.

---

### Task 5: Recompose Library and its sources into clear editorial sections

**Files:**
- Modify: `web/src/client/pages/LibraryPage.tsx`
- Modify: `web/src/client/pages/library/LibraryPracticePage.tsx`
- Modify: `web/src/client/pages/library/LibrarySourcesPage.tsx`
- Modify: `web/src/client/pages/EditorialLibraryPage.tsx`
- Modify: `web/src/client/components/LibraryPracticeBrowser.tsx`
- Modify: `web/src/client/practice/resource-directory.ts`
- Modify: `web/tests/client/library-practice-browser.test.tsx`
- Modify: `web/tests/client/editorial-library.test.tsx`
- Add: `web/tests/client/library-sources.test.tsx`

- [ ] Add failing tests that distinguish 收藏 / 题库 / 外刊 / 来源, retain search/filter/favorites behavior, and require a “电影构图参考” section with external links but no embedded restricted-site media.
- [ ] Run the three focused library tests; expect failures for the new structure/reference section.
- [ ] Build Library as a compact section directory with a saved-item feed, not a mixed tool dashboard.
- [ ] Keep question browsing and PDF/original-practice behavior intact while rendering results as a responsive editorial feed; favorite action sits in metadata/actions, never steals title width.
- [ ] Add FilmGrab, Screenmusings, ShotDeck, and Flim as clearly labeled off-site research references only.
- [ ] Re-run focused tests; expect pass.
- [ ] Commit: `feat: clarify the editorial library hierarchy`.

---

### Task 6: Migrate practice and reading flows to the detail shell

**Files:**
- Modify: `web/src/client/pages/practice/PracticeSession.tsx`
- Modify: `web/src/client/pages/practice/PracticeResult.tsx`
- Modify: `web/src/client/pages/practice/PracticeCapabilityWorkspace.tsx`
- Modify: `web/src/client/components/EditorialReader.tsx`
- Modify: `web/src/client/styles/practice.css`
- Modify: `web/src/client/styles/editorial.css`
- Modify: `web/tests/client/practice-page.test.tsx`
- Modify: `web/tests/client/practice-result-page.test.tsx`
- Modify: `web/tests/client/editorial-reader.test.tsx`

- [ ] Add failing tests for one-line-capable titles, article/main and answer-sheet/aside landmarks, complete-height answer controls, visible submit/check-answer actions, results evidence, and back-navigation labels that do not wrap at desktop widths.
- [ ] Run focused practice/result/reader tests; expect failures against the current custom headers and narrow answer panel.
- [ ] Use `DetailShell` for practice and reader pages. Desktop uses a 3:1 content/rail grid; tablet/mobile stack content then answer rail.
- [ ] Preserve timers, answer state, autosave, scoring, attempt storage, PDF fallback, AI actions, and keyboard behavior.
- [ ] Remove nested scrolling from answer controls except where an actual long document requires it; never constrain a short answer sheet to an arbitrary short viewport.
- [ ] Re-run focused tests and the learning-loop Playwright suite; expect pass.
- [ ] Commit: `feat: unify practice and reader detail flows`.

---

### Task 7: Turn Review, Vocabulary, History, and Progress into one learning loop

**Files:**
- Modify: `web/src/client/pages/review/ReviewIndexPage.tsx`
- Modify: `web/src/client/pages/review/ReviewMistakesPage.tsx`
- Modify: `web/src/client/pages/review/ReviewHistoryPage.tsx`
- Modify: `web/src/client/pages/review/AttemptReviewPage.tsx`
- Modify: `web/src/client/pages/VocabularyPage.tsx`
- Modify: `web/src/client/pages/ProgressPage.tsx`
- Modify: `web/src/client/styles/review.css`
- Modify: `web/src/client/styles/vocabulary.css`
- Modify: `web/src/client/styles/progress.css`
- Modify: `web/tests/client/review-pages.test.tsx`
- Modify: `web/tests/client/vocabulary-page.test.tsx`
- Modify: `web/tests/client/progress-page.test.tsx`

- [ ] Add failing tests for a shared Review lead, next-action links between mistakes/vocabulary/history, vocabulary import + AI extraction + manual add + flip-card review, and evidence metrics rendered with mono numerals.
- [ ] Run the focused review/vocabulary/progress tests; expect structure failures.
- [ ] Render Review as lead story + three evidence stories + signal band; make all next steps actionable.
- [ ] Keep vocabulary level setup, paste/upload, Gemini extraction, manual additions, and cards intact; simplify explanatory copy and use a reading/editorial hierarchy.
- [ ] Treat Progress/History as the same review information architecture rather than separate dashboards.
- [ ] Re-run focused tests; expect pass.
- [ ] Commit: `feat: connect review vocabulary and history`.

---

### Task 8: Finish secondary pages, delete legacy styling, and verify release

**Files:**
- Modify: `web/src/client/pages/FoundationPage.tsx`
- Modify: `web/src/client/pages/LoginPage.tsx`
- Modify: `web/src/client/styles/own-material.css`
- Modify: `web/src/client/styles/*.css`
- Modify: `web/tests/client/pages.test.tsx`
- Modify: `web/tests/e2e/editorial-layout.spec.ts`
- Modify: `web/tests/e2e/foundation.spec.ts`
- Modify: `web/tests/e2e/learning-loop.spec.ts`

- [ ] Add failing checks for consistent masthead/typography, readable login controls, no obsolete dashboard-card styles, no unused old media imports, and no overflow at target viewports.
- [ ] Migrate Foundation/Settings/Login onto the shared editorial vocabulary without changing access-token or Gemini-key behavior.
- [ ] Remove superseded selectors only after `rg` proves they are unused; keep required form/table rules.
- [ ] Run `npm run typecheck`; expect exit 0.
- [ ] Run `npm run test:client`; expect all client tests pass.
- [ ] Run `npm run test:worker`; expect all worker tests pass.
- [ ] Run `npm run test:unit`; expect all unit/audit tests pass.
- [ ] Run `npm run build:sites`; expect a successful Cloudflare-compatible build and asset audit.
- [ ] Run `npm run test:e2e -- --project=chromium`; expect all critical workflows pass.
- [ ] Inspect `/`, `/practice`, one practice detail, `/review`, `/review/vocabulary`, `/library`, `/library/practice`, `/library/editorial`, `/library/sources`, and `/settings` at 1440×900 and 390×844; record screenshots and correct visible clipping, empty-space, alignment, and image-crop defects.
- [ ] Run `git diff --check`; expect no whitespace errors.
- [ ] Commit: `feat: complete the Pandaily editorial redesign`.

## Completion Evidence

- Ten key desktop screenshots and ten matching mobile screenshots show one consistent editorial system.
- Every visible study image is local, responsive, credited, ledgered, and license-verified.
- Restricted film-reference sites are linked only in the sources directory and are never hotlinked or bundled.
- Practice submission, answer checking, result storage, review navigation, favorites, editorial reading, vocabulary extraction, and login all remain functional.
- Typecheck, client tests, worker tests, unit/audit tests, build, and critical Playwright flows pass.
