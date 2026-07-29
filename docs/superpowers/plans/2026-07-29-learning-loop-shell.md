# Learning Loop Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver phase 1 of the approved learning-loop architecture: four primary destinations, deep-linkable route matching, contextual practice entry, a content-only Library, legacy-link compatibility, and a responsive verified shell.

**Architecture:** Replace the fixed-path router with a route matcher that returns a typed route plus an optional canonical redirect. Keep data and marking behavior unchanged: a shared practice-inventory hook feeds Today and Library, Library owns discovery, and a route-aware Practice controller owns execution. Existing Progress and Vocabulary pages remain the phase-1 implementations behind Review subroutes; phase 2 will replace the Review index without duplicating their data logic.

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, Vitest 4, Testing Library, Playwright 1.61, Cloudflare Worker/Sites, existing CSS tokens.

## Global Constraints

- Primary learning navigation is exactly `今日 / 练习 / 复盘 / 资料库`, in that order, on desktop and mobile.
- `设置` is a secondary masthead action, never a fifth primary destination.
- Preserve every current practice mode, automatic-marking path, official PDF/audio viewer, own-material answer sheet, AI practice feedback, notebook, saved item, vocabulary page, coach summary, and history page while changing where each is entered.
- Do not change Worker APIs, D1 schemas, scoring algorithms, source provenance, or claim an official IELTS score.
- Do not expand cloud storage: raw answers, drafts, local files, saved relationships, vocabulary cards, and unfinished local state remain on the current device.
- Reuse the current favorite storage key during phase 1; change visible copy from `收藏` to `保存` without destructive migration.
- Do not add an empty editorial route in this phase; the approved editorial implementation owns `/library/editorial` and `/editorial/:slug` in phase 3.
- Unknown paths render a Not Found page with a `返回今日` action; they never silently become `/library`.
- Legacy `/vocabulary`, `/progress`, and `/practice?item=...` URLs canonicalize with `replaceState`, preserving existing bookmarks without adding a history entry.
- Use the existing typography and layout tokens: `--page-width: 1280px`, `--measure-reading: 68ch`, `--page-gutter: clamp(20px, 3vw, 40px)`, `--touch-target: 44px`, and spacing `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64`.
- Keep the warm-gray paper, white surface, near-black ink, self-hosted CJK fonts, Helvetica-family interface text, and Georgia numeric stack already defined in `web/src/client/styles/tokens.css`.
- Lists use whitespace and fine rules rather than thick bordered cards; each page has one primary heading and one visually dominant current action.
- Acceptance viewports are `1440×900`, `1024×768`, and `390×844`; none may have horizontal overflow, broken button labels, or fixed-height blank regions.
- Every task finishes with targeted tests and a small commit. Run the complete client/worker suite, typecheck, production build, artifact audit, and browser suite before release.

---

### Task 1: Typed route matcher and canonical legacy redirects

**Files:**
- Modify: `web/src/client/app/router.ts:1-107`
- Modify: `web/tests/client/navigation.test.tsx:5-73`

**Interfaces:**
- Produces: `PrimaryPath`, `AppRouteId`, `AppRoute`, `RouteResolution`, `PRIMARY_NAV_ROUTES`, `resolveAppRoute`, `practicePath`, `getCurrentRoute`, `navigate`, and `subscribeToNavigation`.
- Consumes: browser `location`, `history`, and `popstate`; no routing dependency is added.

- [ ] **Step 1: Replace the old fixed-path expectations with failing matcher tests**

```tsx
import {
  PRIMARY_NAV_ROUTES,
  getCurrentRoute,
  navigate,
  practicePath,
  resolveAppRoute,
  subscribeToNavigation,
} from "../../src/client/app/router";

it("matches nested routes and keeps primary ownership separate", () => {
  expect(PRIMARY_NAV_ROUTES.map(({ path, label }) => [path, label])).toEqual([
    ["/", "今日"],
    ["/practice", "练习"],
    ["/review", "复盘"],
    ["/library", "资料库"],
  ]);
  expect(resolveAppRoute("/practice/direct%3Aset-1").route).toMatchObject({
    id: "practice-content",
    primaryPath: "/practice",
    params: { contentId: "direct:set-1" },
  });
  expect(resolveAppRoute("/library/practice?skill=reading").route).toMatchObject({
    id: "library-practice",
    primaryPath: "/library",
  });
  expect(resolveAppRoute("/lost").route.id).toBe("not-found");
});

it("canonicalizes old links without dropping the selected item", () => {
  expect(resolveAppRoute("/vocabulary").redirectTo).toBe("/review/vocabulary");
  expect(resolveAppRoute("/progress").redirectTo).toBe("/review/history");
  expect(
    resolveAppRoute("/practice?item=direct%3Aoriginal-reading-pocket-wetlands-v1")
      .redirectTo,
  ).toBe("/practice/direct%3Aoriginal-reading-pocket-wetlands-v1");
  expect(practicePath("website:mentor-roman-tunnels")).toBe(
    "/practice/website%3Amentor-roman-tunnels",
  );
});
```

- [ ] **Step 2: Run the router tests and verify the old exports fail**

Run: `npm --prefix web run test:client -- navigation`

Expected: FAIL because `PRIMARY_NAV_ROUTES`, `resolveAppRoute`, and `practicePath` are not exported and unknown paths still resolve to `/library`.

- [ ] **Step 3: Implement the typed matcher and navigation contract**

```ts
export type PrimaryPath = "/" | "/practice" | "/review" | "/library";

export type AppRouteId =
  | "today"
  | "practice-landing"
  | "practice-content"
  | "review-index"
  | "review-vocabulary"
  | "review-history"
  | "library-saved"
  | "library-practice"
  | "library-sources"
  | "settings"
  | "not-found";

export interface AppRoute {
  readonly id: AppRouteId;
  readonly pathname: string;
  readonly primaryPath: PrimaryPath | null;
  readonly params: Readonly<{ contentId?: string }>;
  readonly searchParams: URLSearchParams;
}

export interface RouteResolution {
  readonly route: AppRoute;
  readonly redirectTo: string | null;
}

export interface PrimaryNavRoute {
  readonly path: PrimaryPath;
  readonly label: "今日" | "练习" | "复盘" | "资料库";
}

export const PRIMARY_NAV_ROUTES: readonly PrimaryNavRoute[] = Object.freeze([
  { path: "/", label: "今日" },
  { path: "/practice", label: "练习" },
  { path: "/review", label: "复盘" },
  { path: "/library", label: "资料库" },
]);

export function practicePath(contentId: string): string {
  return `/practice/${encodeURIComponent(contentId)}`;
}

export function resolveAppRoute(input: string): RouteResolution;
export function getCurrentRoute(): AppRoute;
export function navigate(
  to: string,
  options?: Readonly<{ replace?: boolean }>,
): void;
export type NavigationListener = (route: AppRoute) => void;
export function subscribeToNavigation(
  listener: NavigationListener,
): () => void;
```

Match exact routes before `/practice/:contentId`; accept one decoded non-empty path segment only. Normalize trailing slashes. Return `redirectTo` for the three legacy forms and `null` for valid or unknown paths. `getCurrentRoute()` performs a single `replaceState` when `redirectTo` is non-null, then returns the canonical match. `navigate()` accepts paths with search parameters, uses the canonical target, and emits one `popstate` event.

- [ ] **Step 4: Run the targeted tests**

Run: `npm --prefix web run test:client -- navigation`

Expected: PASS; the route listener receives an `AppRoute`, legacy redirects use `replaceState`, and an unknown route remains `not-found`.

- [ ] **Step 5: Commit the routing boundary**

```powershell
git add web/src/client/app/router.ts web/tests/client/navigation.test.tsx
git commit -m "feat: add learning loop route matcher"
```

### Task 2: Four-item shell, Review compatibility entry, and Not Found

**Files:**
- Modify: `web/src/client/App.tsx:1-95`
- Modify: `web/src/client/components/AppShell.tsx:1-31`
- Modify: `web/src/client/components/NavigationRail.tsx:1-136`
- Delete: `web/src/client/components/MobileNavigation.tsx`
- Create: `web/src/client/pages/review/ReviewSectionNav.tsx`
- Create: `web/src/client/pages/review/ReviewIndexPage.tsx`
- Create: `web/src/client/pages/NotFoundPage.tsx`
- Modify: `web/tests/client/navigation.test.tsx:75-168`
- Modify: `web/tests/client/accessibility.test.tsx:58-150`

**Interfaces:**
- Consumes: `AppRoute`, `PrimaryPath`, `PRIMARY_NAV_ROUTES`, and `navigate` from Task 1.
- Produces: `AppShellProps.currentRoute: AppRoute`, `NavigationHandler = (to: string) => void`, `ReviewSectionNav`, and route-driven `CurrentPage` dispatch.

- [ ] **Step 1: Add failing shell and page-dispatch tests**

```tsx
render(<NavigationRail currentRoute={resolveAppRoute("/review/history").route} />);
const primary = screen.getByRole("navigation", { name: "主导航" });
expect(within(primary).getAllByRole("link").map((link) => link.textContent)).toEqual([
  "今日", "练习", "复盘", "资料库",
]);
expect(within(primary).getByRole("link", { name: "复盘" })).toHaveAttribute(
  "aria-current", "page",
);
expect(screen.getByRole("link", { name: "设置" })).not.toBe(primary);

window.history.replaceState(null, "", "/not-a-route");
render(<App />);
expect(await screen.findByRole("heading", { name: "页面不存在" })).toBeVisible();
expect(screen.getByRole("link", { name: "返回今日" })).toHaveAttribute("href", "/");
```

- [ ] **Step 2: Run the shell tests and verify the six-item navigation fails**

Run: `npm --prefix web run test:client -- navigation accessibility`

Expected: FAIL because settings, progress, and vocabulary are still primary links and the app switch only accepts fixed paths.

- [ ] **Step 3: Make App dispatch on route IDs**

```tsx
function useCurrentRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentRoute());
  useEffect(() => subscribeToNavigation(setRoute), []);
  return route;
}

function CurrentPage({ route, onLogout, sessionError }: CurrentPageProps) {
  switch (route.id) {
    case "today": return <TodayPage onOpenPractice={(id) => navigate(practicePath(id))} />;
    case "practice-landing": return <PracticePage contentId={null} />;
    case "practice-content": return <PracticePage contentId={route.params.contentId ?? null} />;
    case "review-index": return <ReviewIndexPage />;
    case "review-vocabulary": return <VocabularyPage />;
    case "review-history": return <ProgressPage />;
    case "library-saved": return <LibraryPage />;
    case "library-practice": return <LibraryPracticePage initialSkill={route.searchParams.get("skill")} />;
    case "library-sources": return <LibrarySourcesPage />;
    case "settings": return <FoundationPage kind="settings" onLogout={onLogout} sessionError={sessionError} />;
    case "not-found": return <NotFoundPage />;
  }
}
```

Use temporary imports for the Task 4 Library pages only after Task 4 creates them; until then map both Library subroute IDs to `LibraryPage` so this commit compiles.

- [ ] **Step 4: Render primary and secondary navigation in one responsive masthead**

```tsx
<nav aria-label="主导航" className="site-navigation" data-open={menuOpen}>
  <ul id="primary-navigation-list">
    {PRIMARY_NAV_ROUTES.map((route) => (
      <li key={route.path}><NavigationLink route={route} currentRoute={currentRoute} /></li>
    ))}
  </ul>
</nav>
<a
  className="site-masthead__settings"
  href="/settings"
  aria-current={currentRoute.id === "settings" ? "page" : undefined}
  onClick={handleSettingsClick}
>
  设置
</a>
```

`NavigationLink` marks a primary link current when `currentRoute.primaryPath === route.path`; this keeps `复盘` active at `/review/history` and `资料库` active at `/library/practice`. Remove the unreferenced `MobileNavigation.tsx` rather than maintaining a second route list.

- [ ] **Step 5: Add the phase-1 Review entry and Not Found page**

```tsx
export function ReviewIndexPage() {
  return (
    <div className="page page--review-index">
      <header className="page-header"><h1>复盘</h1></header>
      <ReviewSectionNav current="index" />
      <section className="review-entry-list" aria-label="可用复盘入口">
        <a href="/review/vocabulary"><strong>词汇与表达</strong><span>继续现有卡片和主动回忆</span></a>
        <a href="/review/history"><strong>历史与教练</strong><span>查看作答证据和下一练</span></a>
      </section>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="page page--not-found">
      <header className="page-header"><h1>页面不存在</h1><p>这个链接没有对应的学习内容。</p></header>
      <a className="button button--primary" href="/">返回今日</a>
    </div>
  );
}
```

- [ ] **Step 6: Run the shell tests**

Run: `npm --prefix web run test:client -- navigation accessibility`

Expected: PASS; exactly four primary links render, settings is outside the primary navigation, nested routes keep the correct `aria-current`, and unknown paths remain visible.

- [ ] **Step 7: Commit the new shell**

```powershell
git add web/src/client/App.tsx web/src/client/components/AppShell.tsx web/src/client/components/NavigationRail.tsx web/src/client/components/MobileNavigation.tsx web/src/client/pages/review web/src/client/pages/NotFoundPage.tsx web/tests/client/navigation.test.tsx web/tests/client/accessibility.test.tsx
git commit -m "feat: install four-stage learning shell"
```

### Task 3: Shared practice inventory and canonical content links

**Files:**
- Create: `web/src/client/practice/usePracticeInventory.ts`
- Modify: `web/src/client/practice/question-index.ts:8-176`
- Modify: `web/tests/unit/question-index.test.ts:38-103`
- Create: `web/tests/client/practice-inventory.test.tsx`

**Interfaces:**
- Consumes: `practiceApi.list`, `useCatalog`, `LIVE_PRACTICE_ITEMS`, and `buildPracticeIndex`.
- Produces: `UsePracticeInventoryResult`, `usePracticeInventory()`, `findPracticeItem(items, contentId)`, and `practicePath`-compatible IDs (`direct:`, `official:`, `website:`).

- [ ] **Step 1: Write failing inventory tests**

```tsx
it("loads one reusable index and retries both remote inventories", async () => {
  const { result } = renderHook(() => usePracticeInventory());
  await waitFor(() => expect(result.current.status).toBe("ready"));
  expect(result.current.items.some((item) => item.id === `direct:${SET_ID}`)).toBe(true);
});

it("finds an exact item and never falls back to a similarly named one", () => {
  expect(findPracticeItem(index, "direct:direct-reading-1")?.title).toBe(
    "Direct reading set 1",
  );
  expect(findPracticeItem(index, "direct:missing")).toBeNull();
});
```

- [ ] **Step 2: Run the tests and verify the hook is missing**

Run: `npm --prefix web run test:client -- practice-inventory question-index`

Expected: FAIL because `usePracticeInventory` and `findPracticeItem` do not exist.

- [ ] **Step 3: Implement the shared state without changing the index model**

```ts
export type PracticeInventoryStatus = "loading" | "ready" | "partial" | "error";

export interface UsePracticeInventoryResult {
  readonly status: PracticeInventoryStatus;
  readonly items: readonly PracticeIndexItem[];
  readonly directSets: readonly PracticeSetSummary[];
  readonly retry: () => void;
}

export function findPracticeItem(
  items: readonly PracticeIndexItem[],
  contentId: string,
): PracticeIndexItem | null {
  return items.find((item) => item.id === contentId) ?? null;
}

export function usePracticeInventory(): UsePracticeInventoryResult;
```

Fetch the direct list once per hook instance with `AbortController`, combine it with `useCatalog`, and report `partial` when either source fails but at least one item remains. Do not move API or catalog data into a new store and do not cache learner answers.

- [ ] **Step 4: Run the inventory tests**

Run: `npm --prefix web run test:client -- practice-inventory question-index`

Expected: PASS with exact-ID lookup, abort-safe unmount, partial-state behavior, and retry coverage.

- [ ] **Step 5: Commit the shared inventory**

```powershell
git add web/src/client/practice/usePracticeInventory.ts web/src/client/practice/question-index.ts web/tests/client/practice-inventory.test.tsx web/tests/unit/question-index.test.ts
git commit -m "refactor: share practice content inventory"
```

### Task 4: Make Library the only content browser

**Files:**
- Create: `web/src/client/pages/library/LibrarySectionNav.tsx`
- Create: `web/src/client/pages/library/LibraryPracticePage.tsx`
- Create: `web/src/client/pages/library/LibrarySourcesPage.tsx`
- Create: `web/src/client/components/LibraryPracticeBrowser.tsx`
- Modify: `web/src/client/pages/LibraryPage.tsx:1-486`
- Delete: `web/src/client/components/PracticeQuestionBrowser.tsx`
- Modify: `web/src/client/components/WebsitePracticeDesk.tsx`
- Modify: `web/src/client/styles/components.css:748-1229,1478-2009`
- Modify: `web/src/client/styles/practice.css:148-493`
- Modify: `web/tests/client/pages.test.tsx:88-166`
- Rename: `web/tests/client/practice-question-browser.test.tsx` → `web/tests/client/library-practice-browser.test.tsx`

**Interfaces:**
- Consumes: `usePracticeInventory`, `practicePath`, `PracticeIndexItem`, existing saved-item storage, `STUDY_RESOURCES`, and `WebsitePracticeDesk`.
- Produces: `LibraryPracticePage({ initialSkill }: { initialSkill: string | null })`, `LibraryPracticeBrowserProps`, `LibrarySourcesPage`, and URL-backed Library sections.

- [ ] **Step 1: Write failing Library responsibility tests**

```tsx
render(<LibraryPracticePage initialSkill="reading" />);
expect(await screen.findByRole("heading", { name: "练习" })).toBeVisible();
expect(screen.getByLabelText("科目")).toHaveValue("reading");
expect(screen.getByRole("link", { name: "资料库" })).toHaveAttribute("aria-current", "page");

render(<LibraryPage />);
expect(screen.getByRole("heading", { name: "已保存" })).toBeVisible();
expect(screen.queryByText("学习工具")).not.toBeInTheDocument();
expect(screen.queryByText("我的收藏")).not.toBeInTheDocument();

expect(screen.getByRole("link", { name: "开始学习" })).toHaveAttribute(
  "href", practicePath("direct:reading-drill-one"),
);
expect(screen.getByRole("button", { name: /取消保存/u })).toBeVisible();
```

- [ ] **Step 2: Run the Library tests and verify tab state and old copy fail**

Run: `npm --prefix web run test:client -- pages library-practice-browser`

Expected: FAIL because Library uses in-memory tabs, the full catalog still lives in Practice, and visible actions still say `收藏`.

- [ ] **Step 3: Extract the browser as a pure Library list**

```ts
export interface LibraryPracticeBrowserProps {
  readonly items: readonly PracticeIndexItem[];
  readonly status: PracticeInventoryStatus;
  readonly initialSkill: PracticeIndexSkillFilter;
  readonly onRetry: () => void;
}

export function LibraryPracticeBrowser({
  items,
  status,
  initialSkill,
  onRetry,
}: LibraryPracticeBrowserProps): JSX.Element;
```

Keep search, source filter, 24-row pagination, save state, and truthful counts. Replace the internal viewer state with native `开始学习` links using `practicePath(item.id)`. Rename visible `收藏 / 已收藏 / 取消收藏` to `保存 / 已保存 / 取消保存`; keep `usePracticeFavorites` and its storage key unchanged in this phase.

- [ ] **Step 4: Split Library tabs into deep-link pages**

```tsx
export function LibrarySectionNav({ current }: { current: "saved" | "practice" | "sources" }) {
  return (
    <nav className="section-navigation" aria-label="资料库分类">
      <a href="/library" aria-current={current === "saved" ? "page" : undefined}>已保存</a>
      <a href="/library/practice" aria-current={current === "practice" ? "page" : undefined}>练习</a>
      <a href="/library/sources" aria-current={current === "sources" ? "page" : undefined}>来源</a>
    </nav>
  );
}

export function LibraryPracticePage({ initialSkill }: { initialSkill: string | null }) {
  const inventory = usePracticeInventory();
  return (
    <div className="page page--library">
      <header className="saved-page-header"><h1>练习</h1></header>
      <LibrarySectionNav current="practice" />
      <LibraryPracticeBrowser
        items={inventory.items}
        status={inventory.status}
        initialSkill={parsePracticeSkill(initialSkill)}
        onRetry={inventory.retry}
      />
    </div>
  );
}
```

`LibraryPage` becomes saved items only; `LibrarySourcesPage` owns `STUDY_RESOURCES` search/filter/pagination. Each URL refreshes into the same section. The list contains content and source actions only; no GitHub integration cards and no `学习工具` category remain.

- [ ] **Step 5: Wire App to the new Library pages and run tests**

Run: `npm --prefix web run test:client -- pages library-practice-browser navigation`

Expected: PASS; `/library/practice?skill=reading` initializes the Reading filter, list actions link to exact practice content, and `/library` retains all existing saved IDs.

- [ ] **Step 6: Commit Library ownership**

```powershell
git add web/src/client/App.tsx web/src/client/pages/LibraryPage.tsx web/src/client/pages/library web/src/client/components/LibraryPracticeBrowser.tsx web/src/client/components/PracticeQuestionBrowser.tsx web/src/client/components/WebsitePracticeDesk.tsx web/src/client/styles/components.css web/src/client/styles/practice.css web/tests/client/pages.test.tsx web/tests/client/practice-question-browser.test.tsx web/tests/client/library-practice-browser.test.tsx
git commit -m "feat: move content discovery into library"
```

### Task 5: Turn Practice into a route-aware executor with contextual capabilities

**Files:**
- Create: `web/src/client/pages/practice/PracticeLanding.tsx`
- Create: `web/src/client/pages/practice/PracticeSession.tsx`
- Create: `web/src/client/pages/practice/PracticeResult.tsx`
- Create: `web/src/client/pages/practice/PracticeCapabilityWorkspace.tsx`
- Create: `web/src/client/pages/practice/PracticeSourceSession.tsx`
- Modify: `web/src/client/pages/PracticePage.tsx:1-1622`
- Modify: `web/src/client/styles/practice.css:1-1825`
- Modify: `web/tests/client/practice-page.test.tsx:1-430`
- Modify: `web/tests/client/own-material-answer-sheet.test.tsx`
- Modify: `web/tests/client/website-practice-desk.test.tsx`

**Interfaces:**
- Consumes: `contentId` from the route, `usePracticeInventory`, existing Practice APIs, `OwnMaterialAnswerSheet`, AI review, notebook, official viewer, and website desk logic.
- Produces: `PracticePageProps`, `PracticeLandingProps`, `PracticeSessionProps`, and `PracticeResultProps`; phase 2 extends `PracticeResult` rather than restoring the old monolith.

- [ ] **Step 1: Write failing landing, exact-content, and capability tests**

```tsx
render(<PracticePage contentId={null} />);
expect(screen.getByRole("heading", { name: "练习" })).toBeVisible();
for (const skill of ["Listening", "Reading", "Writing", "Speaking"]) {
  expect(screen.getByRole("link", { name: skill })).toHaveAttribute(
    "href", expect.stringMatching(/^\/library\/practice\?skill=/u),
  );
}
expect(screen.getByRole("link", { name: "使用我的材料" })).toHaveAttribute(
  "href", practicePath("user-material"),
);
expect(screen.queryByText("个人工具")).not.toBeInTheDocument();

render(<PracticePage contentId={`direct:${SET_ID}`} />);
expect(await screen.findByRole("heading", { name: "Pocket wetlands" })).toBeVisible();

render(<PracticePage contentId="direct:missing" />);
expect(await screen.findByRole("heading", { name: "练习不可用" })).toBeVisible();
expect(screen.getByRole("link", { name: "返回练习库" })).toHaveAttribute(
  "href", "/library/practice",
);
```

- [ ] **Step 2: Run Practice tests and verify the catalog-first page fails**

Run: `npm --prefix web run test:client -- practice-page own-material website-practice`

Expected: FAIL because `PracticePage` accepts no `contentId`, renders the whole inventory, and exposes the global `个人工具` accordion.

- [ ] **Step 3: Extract focused presentation interfaces from the existing state machine**

```ts
export interface PracticePageProps {
  readonly contentId: string | null;
}

export interface PracticeLandingProps {
  readonly unavailableContent?: boolean;
}

export interface PracticeSessionProps {
  readonly practiceSet: PracticeSetDetail;
  readonly answers: Readonly<Record<string, string>>;
  readonly answeredCount: number;
  readonly error: string | null;
  readonly submitting: boolean;
  readonly onAnswerChange: (questionId: string, response: string) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly onExit: () => void;
}

export interface PracticeResultProps {
  readonly practiceSet: PracticeSetDetail;
  readonly submission: PracticeSubmissionResponse;
  readonly storageWarning: string | null;
  readonly onRestart: () => void;
  readonly onReturnToLibrary: () => void;
}
```

Move the current question rendering into `PracticeSession` and the current result rendering into `PracticeResult` without altering request payloads, attempt IDs, device-record persistence, or result evidence. `PracticePage` remains the controller for direct sessions and loads `practiceApi.get(setId)` only when `contentId` starts with `direct:`.

- [ ] **Step 4: Route each content kind to its existing execution surface**

```tsx
export function PracticePage({ contentId }: PracticePageProps) {
  if (contentId === null) return <PracticeLanding />;
  if (contentId === "user-material") return <PracticeCapabilityWorkspace />;
  if (contentId.startsWith("direct:")) return <DirectPracticeController setId={contentId.slice(7)} />;
  return <PracticeSourceSession contentId={contentId} />;
}
```

`PracticeSourceSession` resolves exact `official:` and `website:` IDs through `usePracticeInventory` and reuses the current official PDF/audio and `WebsitePracticeDesk` implementations. It never falls back to the first item. Loading, partial inventory, removed content, blocked iframe, and storage failures retain actionable states.

- [ ] **Step 5: Put existing capabilities under the user-material context**

```tsx
export function PracticeCapabilityWorkspace() {
  const [mode, setMode] = useState<"answers" | "draft" | "feedback">("answers");
  return (
    <div className="page page--practice page--practice-material">
      <header className="practice-paper-header"><h1>使用我的材料</h1></header>
      <nav className="capability-navigation" aria-label="材料练习方式">
        <button type="button" aria-pressed={mode === "answers"} onClick={() => setMode("answers")}>答题核对</button>
        <button type="button" aria-pressed={mode === "draft"} onClick={() => setMode("draft")}>写作与口语稿</button>
        <button type="button" aria-pressed={mode === "feedback"} onClick={() => setMode("feedback")}>练习反馈</button>
      </nav>
      {mode === "answers" ? <><OwnMaterialAnswerSheet /><ExternalAnswerBuilder /></> : null}
      {mode === "draft" ? <SkillPracticeNotebook /> : null}
      {mode === "feedback" ? <AiReviewPanel /> : null}
    </div>
  );
}
```

In the implementation, replace the comment with the complete existing component branches moved from `PracticePage.tsx`: `OwnMaterialAnswerSheet` for answer checking, `SkillPracticeNotebook` for drafts, and `AiReviewPanel` for submitted text. Move `ExternalAnswerBuilder` into the answer-check branch beneath the source fields. Do not render the labels `个人工具` or `学习工具`, and do not expose AI review before the user chooses the writing/speaking evidence context.

- [ ] **Step 6: Remove dead project-status and directory functions**

Delete `PracticeCoveragePanel`, `OpenSourceIntegrations`, `OfficialSamplePack`, and `ResourceDirectory` after `rg` confirms they have no render callers. Keep official assets reachable through exact official content and keep source websites in `/library/sources`.

Run: `rg -n "PracticeCoveragePanel|OpenSourceIntegrations|OfficialSamplePack|ResourceDirectory|个人工具|学习工具" web/src/client`

Expected: no user-facing category strings and no obsolete component definitions; `RESOURCE_CATEGORY_LABELS` remains consumed by `LibrarySourcesPage`.

- [ ] **Step 7: Run the executor regression tests**

Run: `npm --prefix web run test:client -- practice-page own-material website-practice library-practice-browser`

Expected: PASS for direct list-to-detail replacement, mixed answers, submission, local save failure, restart, official isolated links, website fallback, and own-material checking.

- [ ] **Step 8: Commit Practice ownership**

```powershell
git add web/src/client/pages/PracticePage.tsx web/src/client/pages/practice web/src/client/styles/practice.css web/tests/client/practice-page.test.tsx web/tests/client/own-material-answer-sheet.test.tsx web/tests/client/website-practice-desk.test.tsx
git commit -m "refactor: make practice a contextual executor"
```

### Task 6: Deep-link Today and replace internal legacy URLs

**Files:**
- Modify: `web/src/client/pages/TodayPage.tsx:1-103`
- Modify: `web/src/client/pages/LibraryPage.tsx`
- Modify: `web/src/client/pages/ProgressPage.tsx:431-620`
- Modify: `web/tests/client/pages.test.tsx:210-246`
- Modify: `web/tests/client/progress-page.test.tsx:250-310`
- Modify: `web/tests/e2e/foundation.spec.ts:96-130`

**Interfaces:**
- Consumes: `usePracticeInventory`, exact direct item IDs, and `practicePath`.
- Produces: `TodayPageProps.onOpenPractice(contentId: string): void`; no internal component emits `/practice?item=` after this task.

- [ ] **Step 1: Add failing exact-link tests**

```tsx
const openPractice = vi.fn();
render(<TodayPage onOpenPractice={openPractice} />);
await user.click(await screen.findByRole("button", { name: "开始" }));
expect(openPractice).toHaveBeenCalledWith(
  "direct:original-reading-pocket-wetlands-v1",
);

expect(screen.getByRole("link", { name: "Pocket wetlands above the city" }))
  .toHaveAttribute(
    "href",
    practicePath("direct:original-reading-pocket-wetlands-v1"),
  );
```

- [ ] **Step 2: Run Today and Progress tests and verify old directory links fail**

Run: `npm --prefix web run test:client -- pages progress-page`

Expected: FAIL because Today calls a zero-argument callback and Progress still emits `/practice?item=direct%3A...`.

- [ ] **Step 3: Select an available direct practice and pass its exact ID**

```ts
export interface TodayPageProps {
  readonly onOpenPractice: (contentId: string) => void;
}

export const PREFERRED_TODAY_SET_ID = "original-reading-pocket-wetlands-v1";

export function chooseTodayPractice(
  items: readonly PracticeIndexItem[],
): DirectPracticeIndexItem | null {
  const direct = items.filter(
    (item): item is DirectPracticeIndexItem => item.kind === "direct",
  );
  return direct.find((item) => item.set.set_id === PREFERRED_TODAY_SET_ID)
    ?? direct[0]
    ?? null;
}
```

Render metadata from the selected `PracticeSetSummary`, label the primary action `开始`, and call `onOpenPractice(item.id)`. If the preferred set is not returned by the API, use the first available direct set; if none is available, show the existing actionable load/error state and never route to a directory.

- [ ] **Step 4: Replace every internal legacy practice link**

Run: `rg -n "\/practice\?item=" web/src/client`

Expected before edit: matches in Library and Progress. Replace each with `practicePath(itemId)`; after edit the command returns no matches. Leave Task 1's compatibility matcher test intact because external bookmarks still use the old form.

- [ ] **Step 5: Update the browser path assertion**

```ts
await page.getByRole("button", { name: "开始" }).click();
await expect(page).toHaveURL(
  /\/practice\/direct%3Aoriginal-reading-pocket-wetlands-v1$/u,
);
await expect(page.getByRole("heading", { name: "Cooling the Block" })).toBeVisible();
```

- [ ] **Step 6: Run targeted tests**

Run: `npm --prefix web run test:client -- pages progress-page navigation`

Expected: PASS; Today, saved items, and coach/history links all target exact content IDs.

- [ ] **Step 7: Commit canonical learning actions**

```powershell
git add web/src/client/pages/TodayPage.tsx web/src/client/pages/LibraryPage.tsx web/src/client/pages/ProgressPage.tsx web/tests/client/pages.test.tsx web/tests/client/progress-page.test.tsx web/tests/e2e/foundation.spec.ts
git commit -m "feat: deep link every practice action"
```

### Task 7: Move technical sources into Settings and finish responsive hierarchy

**Files:**
- Rename: `web/src/client/practice/learning-tools.ts` → `web/src/client/settings/technical-sources.ts`
- Modify: `web/src/client/pages/FoundationPage.tsx:1-79`
- Modify: `web/src/client/styles/layout.css:1-294`
- Modify: `web/src/client/styles/components.css`
- Modify: `web/src/client/styles/progress.css:60-77,415-510`
- Modify: `web/tests/client/pages.test.tsx`
- Modify: `web/tests/client/navigation.test.tsx`
- Modify: `web/tests/e2e/foundation.spec.ts:132-197`

**Interfaces:**
- Consumes: existing `LearningTool` data, renamed without changing URLs or license provenance.
- Produces: `TechnicalSource`, `TECHNICAL_SOURCES`, a settings `技术与来源` section, and four-column compact navigation.

- [ ] **Step 1: Add failing ownership and responsive assertions**

```tsx
render(<FoundationPage kind="settings" />);
expect(screen.getByRole("heading", { name: "技术与来源" })).toBeVisible();
expect(screen.getByRole("link", { name: "OpenIELTS-AI" })).toHaveAttribute(
  "href", "https://github.com/Shpaldik/OpenIELTS-AI",
);
expect(screen.getByRole("link", { name: "English Exam Coach" })).toBeVisible();
```

In Playwright, assert the mobile menu contains four primary links, a visually separated Settings link, and zero horizontal overflow at `390×844`.

- [ ] **Step 2: Run tests and verify Settings lacks technical sources**

Run: `npm --prefix web run test:client -- pages navigation`

Expected: FAIL because GitHub sources are still modeled as Library learning tools.

- [ ] **Step 3: Rename the data model and render it only in Settings**

```ts
export type TechnicalSourceStatus = "connected" | "adapted" | "reference";
export interface TechnicalSource {
  readonly title: string;
  readonly owner: string;
  readonly url: string;
  readonly status: TechnicalSourceStatus;
  readonly useFor: string;
}
export const TECHNICAL_SOURCES: readonly TechnicalSource[] = [
  {
    title: "OpenIELTS-AI",
    owner: "Shpaldik",
    url: "https://github.com/Shpaldik/OpenIELTS-AI",
    status: "connected",
    useFor: "写作、口语文本和阅读错题的站内 AI 练习反馈。",
  },
  {
    title: "English Exam Coach",
    owner: "OleksiiDotsenko",
    url: "https://github.com/OleksiiDotsenko/english-exam-coach",
    status: "adapted",
    useFor: "四科训练流程、学习规划、进度复盘和证据化反馈。",
  },
  {
    title: "IELTS All-in-One Skills",
    owner: "Jobo16",
    url: "https://github.com/Jobo16/ielts-all-in-one-skills",
    status: "adapted",
    useFor: "错题复盘、写作修改、口语训练和词汇回忆工作流。",
  },
  {
    title: "my-ielts",
    owner: "hefengxian",
    url: "https://github.com/hefengxian/my-ielts",
    status: "reference",
    useFor: "学习资料结构与私有导入参考；不在本站重新分发来源不明的题面。",
  },
  {
    title: "IELTS",
    owner: "zeeklog",
    url: "https://github.com/zeeklog/IELTS",
    status: "reference",
    useFor: "大型材料目录与私有整理参考；不在本站重新分发来源不明的题面。",
  },
];
```

Render the five existing entries beneath a real `<h2>技术与来源</h2>` in Settings. Preserve external-link safety with `target="_blank" rel="noopener noreferrer"`. Keep the current data-boundary, Gemini, account, and logout content.

- [ ] **Step 4: Update the shell CSS using current tokens**

Use `repeat(4, minmax(0, 1fr))` for the compact primary menu, keep every link at least `var(--touch-target)`, and give `.site-masthead__settings` a separate rule/spacing treatment rather than inserting it into the primary list. Use shared `.section-navigation`, `.review-entry-list`, and Library list rules; remove styles whose only selectors are `.library-tool-list`, `.practice-tools`, or deleted coverage/project-status components.

- [ ] **Step 5: Run targeted tests and browser flow**

Run: `npm --prefix web run test:client -- pages navigation accessibility`

Expected: PASS with one current primary destination, settings independently current at `/settings`, safe external technical links, and unique element IDs.

Run: `npm --prefix web run test:e2e -- foundation.spec.ts`

Expected: PASS at the configured `1440×900` viewport, including Today exact-content navigation, desktop masthead behavior, compact menu behavior, official-resource isolation, focus reset, and no-overflow assertions.

- [ ] **Step 6: Commit settings ownership and visual hierarchy**

```powershell
git add web/src/client/practice/learning-tools.ts web/src/client/settings/technical-sources.ts web/src/client/pages/FoundationPage.tsx web/src/client/styles/layout.css web/src/client/styles/components.css web/src/client/styles/progress.css web/tests/client/pages.test.tsx web/tests/client/navigation.test.tsx web/tests/e2e/foundation.spec.ts
git commit -m "feat: move technical sources into settings"
```

### Task 8: Full regression, artifact audit, and viewport acceptance

**Files:**
- Modify only if a regression exposes a phase-1 defect: files already listed in Tasks 1-7
- Verification output: `web/dist/` (generated and not committed)

**Interfaces:**
- Consumes: the complete phase-1 shell.
- Produces: a releasable Sites artifact and evidence that every preserved feature still has a reachable route.

- [ ] **Step 1: Scan for forbidden old hierarchy and stale URLs**

Run: `rg -n "个人工具|学习工具|我的收藏|\/practice\?item=|APP_ROUTES|resolveAppPath|getCurrentPath" web/src/client web/tests/client`

Expected: no runtime UI matches; compatibility text may appear only in Task 1 tests. If an old router symbol remains, migrate its consumer to the Task 1 interface before continuing.

- [ ] **Step 2: Run the full automated suite**

Run: `npm --prefix web test`

Expected: PASS for all client and Worker test files with zero failed tests.

Run: `npm --prefix web run typecheck`

Expected: exit code 0 with no TypeScript diagnostics.

- [ ] **Step 3: Build and audit the production artifact**

Run: `npm --prefix web run build`

Expected: Vite production build succeeds, secret scrubbing succeeds, and `scripts/audit-dist.mjs` reports a clean artifact.

Run: `npm --prefix web run audit:dist`

Expected: exit code 0 and no private material, raw answer, credential, or unsupported official-content finding.

- [ ] **Step 4: Run the complete browser suite**

Run: `npm --prefix web run test:e2e`

Expected: all Chromium scenarios pass against the local Cloudflare Worker.

- [ ] **Step 5: Perform the three-viewport route matrix**

Start: `npm --prefix web run dev -- --host 127.0.0.1 --port 4188 --strictPort`

Expected: local Worker reports ready and `/api/v1/health` returns success.

At `1440×900`, `1024×768`, and `390×844`, inspect `/`, `/practice`, one `/practice/direct%3A...` session, `/review`, `/review/vocabulary`, `/review/history`, `/library`, `/library/practice?skill=reading`, `/library/sources`, `/settings`, and `/missing`. For every route verify: one `<h1>`, correct primary `aria-current`, visible first-screen action, no horizontal overflow, no broken button label, and refresh persistence. On mobile also open/close the menu with click and Escape; Settings must remain secondary.

- [ ] **Step 6: Verify legacy bookmarks in the browser**

Open `/vocabulary`, `/progress`, and `/practice?item=direct%3Aoriginal-reading-pocket-wetlands-v1` directly.

Expected: the address bar is replaced with `/review/vocabulary`, `/review/history`, and `/practice/direct%3Aoriginal-reading-pocket-wetlands-v1`; browser Back does not visit an intermediate compatibility page.

- [ ] **Step 7: Commit only regression fixes, then prepare the Sites bundle**

If verification required a code fix, commit that focused fix first. Then run:

```powershell
npm --prefix web run build:sites
git status --short
```

Expected: Sites preparation succeeds; only intentional source/test/docs changes are tracked, and generated `web/dist/` output is not staged unless the repository already tracks it.

- [ ] **Step 8: Final implementation commit gate**

```powershell
git status --short
git log --oneline -8
```

Expected: the worktree contains no accidental files, and Tasks 1-7 appear as independently reviewable commits. Do not publish until the production secret/configuration owner confirms the Sites environment is unchanged.
