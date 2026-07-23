# IELTS Workbench Layout Density Implementation Plan

**Goal:** Remove accidental whitespace and alignment failures across Today, Practice, Library, and Progress without changing the visual theme or application behavior.

**Architecture:** Keep the change CSS-only unless browser QA proves a DOM constraint cannot be solved safely. Each stylesheet remains responsible for its existing page family. Preserve readable type sizes and 44px touch targets while replacing decorative/fixed dimensions with content-driven layout.

**Tech stack:** React 19, TypeScript, Vite, CSS, Vitest, Playwright.

---

## Task 1: Tighten Today and Library

**File:** `web/src/client/styles/components.css`

- Keep the existing Today header stack override.
- Keep `.exam-cover-sheet` hidden at every breakpoint and make the recommendation body full width.
- Reduce answer-sheet row height to 72px.
- Keep three Today ledger columns down to 360px; add an extreme-narrow fallback only below 340px.
- Remove Library card minimum heights and large fluid row gaps.
- Let resource links follow their descriptions instead of being pushed to a synthetic bottom edge.

**Check:** `git diff --check -- web/src/client/styles/components.css`

## Task 2: Tighten Practice catalog and answer workspace

**File:** `web/src/client/styles/practice.css`

- Remove the duplicate gap before personal tools.
- Reduce catalog card minimum height and padding while preserving favorite controls.
- Keep the return action on one line with enough intrinsic width.
- Fix desktop practice-header grid rows so title, intro, and metadata share the same vertical block.
- Reduce mobile practice header/workspace gaps.
- Reduce repeated question padding and option spacing without lowering touch targets.
- Narrow the reading passage marker column on mobile.

**Check:** `git diff --check -- web/src/client/styles/practice.css`

## Task 3: Tighten global and Progress spacing

**Files:** `web/src/client/styles/layout.css`, `web/src/client/styles/progress.css`

- Reduce fixed page-bottom padding on desktop and mobile.
- Reduce Progress empty-state double spacing and use the available page width.

**Check:** `git diff --check -- web/src/client/styles/layout.css web/src/client/styles/progress.css`

## Task 4: Automated verification

Run from `web`:

1. `npm run test:client`
2. `npm run test:worker`
3. `npm run typecheck`
4. `npm run build`
5. `npm run test:e2e`

No existing data, navigation, login, answer submission, or accessibility behavior may regress.

## Task 5: Visual verification

Use the local preview at `http://127.0.0.1:4188` and inspect:

- `/`
- `/practice`
- `/practice?item=direct%3Aoriginal-reading-coastal-drones-v1`
- `/library`
- `/progress`

At viewport widths 1440px, 1024px, and 390px:

- verify `scrollWidth <= clientWidth`;
- inspect block heights and gaps;
- confirm return buttons stay on one line;
- confirm the answer panel uses the available width;
- confirm touch targets remain at least 44px.

## Task 6: Publish

- Commit the verified implementation.
- Push `master` to GitHub.
- Build the exact pushed source for Sites.
- Save and deploy a new Sites version.
- Verify `https://ielts.awoelexuan.com` and its health endpoint.
