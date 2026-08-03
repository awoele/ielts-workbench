# Pandaily Editorial Card Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Replace the IELTS Workbench black-rule newspaper UI with one coherent Pandaily-inspired editorial card system while preserving every learning workflow and reserving stable placeholder media slots for later images.

**Architecture:** Establish shared typography, color, spacing, card, status, and media primitives first. Migrate each page group onto those primitives without changing API, storage, scoring, or source contracts. Missing media always renders a stable CSS placeholder; no image enters this implementation.

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, CSS, Vitest/Testing Library, Playwright, Cloudflare Worker runtime.

## Global Constraints

- Canvas #FBFBF9; surface #FFFFFF; accent #D32F2F; control line #E7E4DE.
- Cards use 8px radius and subtle shadow. Page sections use whitespace, not full-width black rules.
- UI/Chinese uses Manrope plus Noto Sans SC; English display uses Fraunces 600; numbers use IBM Plex Mono.
- Fonts are bundled locally. No runtime font CDN.
- Do not generate, search, download, upload, or hotlink images.
- Media slots render CSS placeholders when src is absent.
- Keep auth, API, provenance, scoring, content, persistence, and privacy behavior unchanged.
- Keep primary navigation exactly 今日 / 练习 / 复盘 / 资料库; 设置 remains secondary.
- Preserve Today → Practice → Result → Review → Next Task.
- Verify 1440×900, 1024×768, 768×1024, and 390×844.

---

### Task 1: Typography, tokens, and media primitives

**Files:**
- Modify: web/package.json
- Modify: web/package-lock.json
- Modify: web/src/client/main.tsx
- Modify: web/src/client/styles/tokens.css
- Modify: web/src/client/styles/base.css
- Modify: web/src/client/styles/components.css
- Create: web/src/client/components/MediaFrame.tsx
- Create: web/src/client/components/EvidenceIndex.tsx
- Create: web/tests/client/design-system.test.tsx

**Interfaces:**
- Produces MediaAspect = "hero" | "landscape" | "thumbnail" | "reader" | "portrait".
- Produces MediaFrame with optional src, alt, focalPoint, aspect, eager, caption, label, and className.
- Produces EvidenceIndex with children and accent/neutral tone.
- Produces shared classes surface-card, media-frame, evidence-index, meta-row, and stat-card.

- [ ] **Step 1: Write the failing component and token tests**

~~~tsx
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MediaFrame } from "../../src/client/components/MediaFrame";

afterEach(cleanup);

describe("editorial design system", () => {
  it("uses a decorative placeholder when no image exists", () => {
    const { container } = render(
      <MediaFrame aspect="hero" label="Reading visual" />,
    );
    expect(container.querySelector('[data-media-placeholder="true"]')).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders real media with explicit loading and focal point", () => {
    render(
      <MediaFrame
        src="/assets/example.webp"
        alt="Rooftop garden"
        focalPoint="50% 35%"
        eager
      />,
    );
    expect(screen.getByRole("img", { name: "Rooftop garden" })).toHaveAttribute(
      "loading",
      "eager",
    );
    expect(screen.getByRole("img")).toHaveStyle({ objectPosition: "50% 35%" });
  });

  it("falls back to the same placeholder when an image fails", () => {
    const { container } = render(
      <MediaFrame src="/missing.webp" alt="Missing" aspect="thumbnail" />,
    );
    fireEvent.error(screen.getByRole("img", { name: "Missing" }));
    expect(container.querySelector('[data-media-placeholder="true"]')).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("defines the approved palette and card radius", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/client/styles/tokens.css"),
      "utf8",
    ).toLowerCase();
    expect(css).toContain("--paper: #fbfbf9");
    expect(css).toContain("--surface: #ffffff");
    expect(css).toContain("--accent: #d32f2f");
    expect(css).toContain("--radius-medium: 8px");
    expect(css).toContain("--shadow-sm:");
  });
});
~~~

- [ ] **Step 2: Run the test and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/design-system.test.tsx
~~~

Expected: FAIL because MediaFrame is missing and current tokens use black accent and zero radius.

- [ ] **Step 3: Install bundled fonts**

~~~powershell
npm install @fontsource-variable/manrope@5.3.0 @fontsource-variable/fraunces@5.3.0 @fontsource/ibm-plex-mono@5.3.0
~~~

Add to main.tsx before local CSS imports:

~~~ts
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
~~~

- [ ] **Step 4: Implement MediaFrame**

~~~tsx
import { useEffect, useState, type CSSProperties } from "react";

export type MediaAspect =
  | "hero"
  | "landscape"
  | "thumbnail"
  | "reader"
  | "portrait";

export interface MediaFrameProps {
  src?: string | null;
  alt?: string;
  focalPoint?: string;
  aspect?: MediaAspect;
  eager?: boolean;
  caption?: string;
  label?: string;
  className?: string;
}

export function MediaFrame({
  src,
  alt = "",
  focalPoint = "50% 50%",
  aspect = "landscape",
  eager = false,
  caption,
  label = "Visual reserved",
  className,
}: MediaFrameProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const classes = ["media-frame", "media-frame--" + aspect, className]
    .filter(Boolean)
    .join(" ");

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className={classes}
        data-media-placeholder="true"
      >
        <span className="media-frame__placeholder-label">{label}</span>
      </div>
    );
  }

  return (
    <figure className={classes}>
      <img
        alt={alt}
        decoding="async"
        loading={eager ? "eager" : "lazy"}
        onError={() => setFailed(true)}
        src={src}
        style={{ objectPosition: focalPoint } as CSSProperties}
      />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}
~~~

Implement EvidenceIndex:

~~~tsx
import type { ReactNode } from "react";

export function EvidenceIndex({
  children,
  tone = "accent",
}: {
  children: ReactNode;
  tone?: "accent" | "neutral";
}) {
  return (
    <p className="evidence-index" data-tone={tone}>
      {children}
    </p>
  );
}
~~~

- [ ] **Step 5: Replace global tokens and primitives**

Set these exact tokens and keep old variable names only as compatibility aliases:

~~~css
:root {
  --paper: #fbfbf9;
  --surface: #ffffff;
  --wash: #f0efeb;
  --ink: #151515;
  --muted: #68645f;
  --quiet: #918d86;
  --line: #e7e4de;
  --line-soft: #efede8;
  --accent: #d32f2f;
  --accent-soft: #fcebec;
  --success: #47613d;
  --radius-small: 6px;
  --radius-medium: 8px;
  --radius-large: 8px;
  --shadow-sm:
    0 1px 2px rgba(20, 18, 15, 0.04),
    0 8px 24px rgba(20, 18, 15, 0.035);
  --shadow-hover:
    0 2px 4px rgba(20, 18, 15, 0.05),
    0 14px 34px rgba(20, 18, 15, 0.07);
  --font-display: "Fraunces Variable", "IELTS CJK Sans", serif;
  --font-sans: "Manrope Variable", "IELTS CJK Sans", sans-serif;
  --font-numeric: "IBM Plex Mono", "SFMono-Regular", Consolas, monospace;
}
~~~

Edit existing button/input definitions in components.css. Add the shared card/media/meta classes there and remove conflicting zero-radius primitive declarations instead of appending a second theme.

Use these exact media ratios:

~~~css
.media-frame--hero { aspect-ratio: 16 / 10; }
.media-frame--landscape { aspect-ratio: 3 / 2; }
.media-frame--thumbnail { aspect-ratio: 4 / 3; }
.media-frame--reader { aspect-ratio: 21 / 9; }
.media-frame--portrait { aspect-ratio: 4 / 5; }
~~~

- [ ] **Step 6: Run focused and full client tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/design-system.test.tsx
npm run test:client
~~~

Expected: PASS.

- [ ] **Step 7: Commit**

~~~powershell
git add web/package.json web/package-lock.json web/src/client/main.tsx web/src/client/styles/tokens.css web/src/client/styles/base.css web/src/client/styles/components.css web/src/client/components/MediaFrame.tsx web/src/client/components/EvidenceIndex.tsx web/tests/client/design-system.test.tsx
git commit -m "feat: establish editorial card design system"
~~~

### Task 2: Masthead and global shell

**Files:**
- Modify: web/src/client/components/NavigationRail.tsx
- Modify: web/src/client/styles/layout.css
- Modify: web/src/client/styles/components.css
- Modify: web/tests/client/navigation.test.tsx
- Modify: web/tests/e2e/foundation.spec.ts

**Interfaces:**
- Consumes Task 1 tokens and card primitives.
- Preserves NavigationRailProps, native link behavior, modified-click behavior, Escape focus restoration, and four primary routes.
- Produces a sticky white masthead without hard black rules.

- [ ] **Step 1: Extend the navigation test**

~~~tsx
expect(screen.getByRole("link", { name: "IELTS workbench" })).toHaveAttribute(
  "href",
  "/",
);
expect(
  within(screen.getByRole("navigation", { name: "主导航" }))
    .getAllByRole("link"),
).toHaveLength(4);
~~~

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/navigation.test.tsx
~~~

Expected: FAIL because the brand is currently a div.

- [ ] **Step 3: Convert the brand to a native home link**

Use the existing isUnmodifiedPrimaryClick and handleNavigate functions:

~~~tsx
<a
  aria-label="IELTS workbench"
  className="site-brand"
  href="/"
  onClick={(event) => {
    if (event.defaultPrevented || !isUnmodifiedPrimaryClick(event)) return;
    event.preventDefault();
    handleNavigate("/");
  }}
>
  <span className="site-brand__mark">IELTS</span>
  <span className="site-brand__name">workbench</span>
</a>
~~~

- [ ] **Step 4: Rewrite shell selectors in place**

~~~css
.site-masthead {
  position: sticky;
  inset-block-start: 0;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 1px 0 rgba(21, 21, 21, 0.06);
  backdrop-filter: blur(16px);
}

.site-masthead__primary {
  min-height: 68px;
  border: 0;
}

.site-navigation__link[aria-current="page"] {
  color: var(--accent);
}

.site-navigation__link::after {
  display: none;
}

.page-header,
.page-section + .page-section {
  border: 0;
}
~~~

The mobile menu uses a white 8px panel and shadow, never a black top/bottom rule.

- [ ] **Step 5: Run navigation and responsive shell tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/navigation.test.tsx tests/client/accessibility.test.tsx
npx playwright test tests/e2e/foundation.spec.ts
~~~

Expected: PASS at desktop and 390px with no horizontal overflow.

- [ ] **Step 6: Commit**

~~~powershell
git add web/src/client/components/NavigationRail.tsx web/src/client/styles/layout.css web/src/client/styles/components.css web/tests/client/navigation.test.tsx web/tests/e2e/foundation.spec.ts
git commit -m "feat: refine editorial masthead and shell"
~~~

### Task 3: Today and Practice landing

**Files:**
- Modify: web/src/client/pages/TodayPage.tsx
- Modify: web/src/client/pages/practice/PracticeLanding.tsx
- Modify: web/src/client/styles/components.css
- Modify: web/src/client/styles/practice.css
- Modify: web/tests/client/today-page.test.tsx
- Modify: web/tests/client/practice-page.test.tsx

**Interfaces:**
- Consumes MediaFrame and EvidenceIndex from Task 1.
- Preserves TodayPageProps, PracticeLandingProps, canonical deep links, local session, and queue behavior.
- Produces one Today hero card and a responsive four-skill card grid.

- [ ] **Step 1: Add failing structure tests**

~~~tsx
const hero = container.querySelector('[data-today-hero="true"]');
expect(hero).not.toBeNull();
expect(hero?.querySelector('[data-media-placeholder="true"]')).not.toBeNull();
expect(screen.getByRole("button", { name: "开始" })).toBeVisible();

const skills = screen.getByRole("navigation", {
  name: "按科目选择练习",
});
expect(skills.querySelectorAll('[data-skill-card="true"]')).toHaveLength(4);
~~~

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/today-page.test.tsx tests/client/practice-page.test.tsx
~~~

Expected: FAIL because the new hero/card markers do not exist.

- [ ] **Step 3: Recompose Today with existing task objects**

~~~tsx
<section
  className="today-recommendation surface-card"
  data-today-hero="true"
  aria-labelledby="today-recommendation-title"
>
  <div className="today-recommendation__copy">
    <EvidenceIndex>
      {primary.kind === "review" ? "待复盘" : "下一练"}
    </EvidenceIndex>
    <h1 id="today-recommendation-title">{primary.title}</h1>
    <a
      className="button button--primary today-recommendation__action"
      href={primary.href}
      role="button"
      onClick={(event) => openTask(event, primary)}
    >
      {primary.actionLabel}
    </a>
  </div>
  <MediaFrame aspect="hero" label="Today visual" eager />
</section>
~~~

Render current duration/skill metadata inline in a meta-row.

- [ ] **Step 4: Recompose PracticeLanding**

Keep the current continue-session and queue branches. Put the chosen next task in one surface card. Render the existing skillEntries as links with data-skill-card=true and a MediaFrame placeholder. Keep 使用我的材料 linked to /practice/user-material.

- [ ] **Step 5: Rewrite the page selectors**

Today uses a 56/44 desktop hero and stacked mobile layout. Practice skills use four columns above 1024px, two columns from 768px, and one column below 768px. Remove the current connected line-grid borders from the migrated selectors.

- [ ] **Step 6: Run focused tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/today-page.test.tsx tests/client/practice-page.test.tsx tests/client/today-planner.test.ts
~~~

Expected: PASS and exact content IDs remain unchanged.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/pages/TodayPage.tsx web/src/client/pages/practice/PracticeLanding.tsx web/src/client/styles/components.css web/src/client/styles/practice.css web/tests/client/today-page.test.tsx web/tests/client/practice-page.test.tsx
git commit -m "feat: redesign today and practice entry"
~~~

### Task 4: Practice library and saved content

**Files:**
- Modify: web/src/client/components/LibraryPracticeBrowser.tsx
- Modify: web/src/client/pages/library/LibraryPracticePage.tsx
- Modify: web/src/client/pages/LibraryPage.tsx
- Modify: web/src/client/pages/library/LibrarySourcesPage.tsx
- Modify: web/src/client/pages/library/LibrarySectionNav.tsx
- Modify: web/src/client/styles/components.css
- Modify: web/src/client/styles/practice.css
- Modify: web/tests/client/library-practice-browser.test.tsx
- Modify: web/tests/client/pages.test.tsx

**Interfaces:**
- Consumes MediaFrame, surface-card, and meta-row.
- Preserves LibraryPracticeBrowserProps, PAGE_SIZE=24, filters, pagination, saved state, queue state, and answerMode.
- Produces one media placeholder per exercise card and a single filter surface.

- [ ] **Step 1: Add a failing catalog-card test**

~~~tsx
const list = screen.getByRole("list", { name: "练习列表" });
const cards = within(list).getAllByRole("article");
expect(cards[0]?.querySelector('[data-media-placeholder="true"]')).not.toBeNull();
expect(
  within(cards[0]!).getByRole("button", { name: /保存：/u }),
).toHaveAttribute("aria-pressed", "false");
expect(
  within(cards[0]!).getByRole("button", { name: /稍后练：/u }),
).toHaveAttribute("aria-pressed", "false");
~~~

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/library-practice-browser.test.tsx
~~~

Expected: FAIL because current rows have no media frame.

- [ ] **Step 3: Recompose PracticeItem**

~~~tsx
<article className="practice-question-browser__card media-card">
  <MediaFrame aspect="thumbnail" label={item.skills.join(" / ") + " visual"} />
  <div className="media-card__body">
    <span className="media-card__rubric">
      <strong>{kindLabels[item.kind]}</strong>
      <span>{item.sourceLabel}</span>
    </span>
    <a
      className="media-card__title"
      href={practicePath(item.id)}
      aria-label={"开始学习：" + item.title}
    >
      {item.title}
    </a>
    <span className="media-card__meta">
      {item.skills.map((itemSkill) => skillLabels[itemSkill]).join(" / ")}
      {" · "}
      {item.questionCount === null
        ? formatTaskType(item.taskType)
        : item.questionCount + " 题"}
    </span>
    <div className="media-card__actions">
      <button
        type="button"
        aria-label={(saved ? "取消保存：" : "保存：") + item.title}
        aria-pressed={saved}
        onClick={onToggleSaved}
      >
        {saved ? "已保存" : "保存"}
      </button>
      <button
        type="button"
        aria-label={(queued ? "已加入稍后练：" : "稍后练：") + item.title}
        aria-pressed={queued}
        onClick={onToggleQueued}
      >
        {queued ? "已加入稍后练" : "稍后练"}
      </button>
    </div>
  </div>
</article>
~~~

Do not add a cover field or change the index contract.

- [ ] **Step 4: Migrate the surrounding library**

Place search, skill, and source filters in one surface card. Make saved/practice/editorial/source sections reuse the same section nav and card language. Keep save and queue as separate aria-pressed actions.

- [ ] **Step 5: Delete duplicate library selector blocks**

After the migrated definitions are complete, remove later duplicate definitions of saved-page-header, library-item, and practice-question-browser card selectors. Keep one canonical block per component.

- [ ] **Step 6: Run library tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/library-practice-browser.test.tsx tests/client/pages.test.tsx tests/client/practice-inventory.test.tsx
~~~

Expected: PASS with 24-item pagination and filter behavior unchanged.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/components/LibraryPracticeBrowser.tsx web/src/client/pages/library/LibraryPracticePage.tsx web/src/client/pages/LibraryPage.tsx web/src/client/pages/library/LibrarySourcesPage.tsx web/src/client/pages/library/LibrarySectionNav.tsx web/src/client/styles/components.css web/src/client/styles/practice.css web/tests/client/library-practice-browser.test.tsx web/tests/client/pages.test.tsx
git commit -m "feat: rebuild the learning library as media cards"
~~~

### Task 5: Practice session and result

**Files:**
- Modify: web/src/client/pages/practice/PracticeSession.tsx
- Modify: web/src/client/pages/practice/PracticeResult.tsx
- Modify: web/src/client/styles/practice.css
- Modify: web/src/client/styles/own-material.css
- Modify: web/tests/client/practice-page.test.tsx
- Modify: web/tests/client/practice-result.test.tsx
- Modify: web/tests/client/own-material-answer-sheet.test.tsx

**Interfaces:**
- Consumes MediaFrame, surface-card, meta-row, and accent answer-state tokens.
- Preserves PracticeSessionProps, PracticeResultProps, field names, submission, retry UUID, capture, and result bridge behavior.
- Produces a 60/40 desktop workspace and stacked mobile flow.

- [ ] **Step 1: Add failing structure and selected-state tests**

~~~tsx
expect(container.querySelector('[data-practice-header="true"]')).not.toBeNull();
expect(container.querySelector('[data-practice-passage="true"]')).not.toBeNull();
expect(container.querySelector('[data-answer-sheet="true"]')).not.toBeNull();

await user.click(screen.getByLabelText("Urban heat"));
expect(screen.getByLabelText("Urban heat").closest("label")).toHaveAttribute(
  "data-selected",
  "true",
);
~~~

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/practice-page.test.tsx tests/client/practice-result.test.tsx
~~~

- [ ] **Step 3: Recompose PracticeSession without changing form data**

Change only the current opening tags, leaving their existing children, IDs, and handlers in place:

~~~tsx
<header
  className="practice-paper-header surface-card"
  data-practice-header="true"
>

<article
  className="reading-passage surface-card"
  data-practice-passage="true"
  id="reading-passage"
  aria-labelledby="passage-title"
>

<aside
  className="question-sheet surface-card"
  data-answer-sheet="true"
  id="answer-sheet"
  aria-label="答题区"
>
~~~

Insert MediaFrame immediately after the Reading passage eyebrow. Add data-selected to the existing option label from its checked comparison.

- [ ] **Step 4: Recompose PracticeResult**

Keep header#practice-result and focus behavior. Make it one summary card with score, accuracy, and current actions. Keep action order: 复盘错题, 摘录词句, 完成本次复盘; demote retry/library to quiet actions. Render each result list item as a status card. Do not add media.

- [ ] **Step 5: Rewrite workspace CSS**

~~~css
.practice-workspace {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(340px, 2fr);
  gap: 24px;
  align-items: start;
}

.question-sheet {
  position: sticky;
  inset-block-start: 92px;
  max-height: calc(100dvh - 116px);
  overflow: auto;
}

.question-option[data-selected="true"] {
  border-color: var(--accent);
  background: var(--accent-soft);
}

@media (max-width: 1023px) {
  .practice-workspace { grid-template-columns: 1fr; }
  .question-sheet { position: static; max-height: none; }
}
~~~

Remove black title bars and page-spanning rules from the migrated session/result selectors.

- [ ] **Step 6: Run focused and learning-loop tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/practice-page.test.tsx tests/client/practice-result.test.tsx tests/client/own-material-answer-sheet.test.tsx
npx playwright test tests/e2e/learning-loop.spec.ts
~~~

Expected: PASS at desktop and mobile.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/pages/practice/PracticeSession.tsx web/src/client/pages/practice/PracticeResult.tsx web/src/client/styles/practice.css web/src/client/styles/own-material.css web/tests/client/practice-page.test.tsx web/tests/client/practice-result.test.tsx web/tests/client/own-material-answer-sheet.test.tsx
git commit -m "feat: modernize practice and result workspaces"
~~~

### Task 6: Review and vocabulary

**Files:**
- Modify: web/src/client/pages/review/ReviewIndexPage.tsx
- Modify: web/src/client/pages/review/ReviewMistakesPage.tsx
- Modify: web/src/client/pages/review/ReviewHistoryPage.tsx
- Modify: web/src/client/pages/review/AttemptReviewPage.tsx
- Modify: web/src/client/pages/review/ReviewSectionNav.tsx
- Modify: web/src/client/pages/VocabularyPage.tsx
- Modify: web/src/client/styles/review.css
- Modify: web/src/client/styles/progress.css
- Modify: web/src/client/styles/vocabulary.css
- Modify: web/tests/client/review-pages.test.tsx
- Modify: web/tests/client/vocabulary-page.test.tsx

**Interfaces:**
- Consumes surface-card, stat-card, numeric font, buttons, and status primitives.
- Preserves review stores, due scheduling, attempt deep links, vocabulary extraction, manual cards, and rating.
- Produces a review dashboard and accessible vocabulary tabs.

- [ ] **Step 1: Add failing dashboard and tab tests**

~~~tsx
const dashboard = screen.getByRole("region", { name: "复盘概览" });
expect(dashboard.querySelectorAll(".stat-card")).toHaveLength(3);
expect(screen.getByRole("navigation", { name: "复盘分区" })).toBeVisible();

expect(screen.getByRole("tab", { name: "今日复习" })).toHaveAttribute(
  "aria-selected",
  "true",
);
expect(screen.getByRole("tab", { name: "AI 摘录" })).toBeVisible();
expect(screen.getByRole("tab", { name: "管理" })).toBeVisible();
~~~

For an empty vocabulary workspace, assert AI 摘录 is selected instead.

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/review-pages.test.tsx tests/client/vocabulary-page.test.tsx
~~~

- [ ] **Step 3: Recompose review pages**

Add role=region aria-label="复盘概览" around three stat cards. Put next session and coach evidence into separate surface cards. Render due/history/mistake entries as cards. Keep ReviewSectionNav URLs, current link, repository calls, and all evidence text unchanged.

- [ ] **Step 4: Introduce vocabulary tabs without duplicating state**

~~~tsx
type VocabularyPanel = "review" | "extract" | "manage";

const [panel, setPanel] = useState<VocabularyPanel>(() =>
  workspace.cards.length > 0 ? "review" : "extract",
);
~~~

Render role=tablist, role=tab buttons, aria-selected, aria-controls, and three conditional tabpanels. Move existing JSX blocks:

- review: flip card and rating controls;
- extract: title, text/file input, AI extract, status;
- manage: baseline, materials, card list, manual add/delete.

Do not duplicate store/extractor handlers or alter VocabularyPageProps.

- [ ] **Step 5: Rewrite review/progress/vocabulary styles**

Remove ledger borders and vertical separators. Use responsive KPI cards, one-column mobile cards, scrollable tabs only below their content width, and IBM Plex Mono for score/stat values.

- [ ] **Step 6: Run all review/vocabulary tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/review-pages.test.tsx tests/client/vocabulary-page.test.tsx tests/client/vocabulary-workspace.test.ts tests/client/review-store.test.ts tests/client/progress-page.test.tsx
~~~

Expected: PASS with due-card scheduling and history behavior unchanged.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/pages/review web/src/client/pages/VocabularyPage.tsx web/src/client/styles/review.css web/src/client/styles/progress.css web/src/client/styles/vocabulary.css web/tests/client/review-pages.test.tsx web/tests/client/vocabulary-page.test.tsx
git commit -m "feat: unify review and vocabulary workspaces"
~~~

### Task 7: Editorial, login, and settings

**Files:**
- Modify: web/src/client/pages/EditorialLibraryPage.tsx
- Modify: web/src/client/components/EditorialReader.tsx
- Modify: web/src/client/pages/EditorialReaderPage.tsx
- Modify: web/src/client/pages/LoginPage.tsx
- Modify: web/src/client/pages/FoundationPage.tsx
- Modify: web/src/client/styles/editorial.css
- Modify: web/src/client/styles/components.css
- Modify: web/tests/client/editorial-library-page.test.tsx
- Modify: web/tests/client/editorial-reader.test.tsx
- Modify: web/tests/client/session.test.tsx
- Modify: web/tests/client/pages.test.tsx

**Interfaces:**
- Consumes MediaFrame, surface-card, media-card, and meta-row.
- Preserves EditorialClient, generation polling, same-origin attachments, vocabulary provenance, login/session, and settings actions.
- Produces placeholder-led editorial cards and reader hero; existing attachment images remain functional.

- [ ] **Step 1: Add failing editorial placeholder tests**

~~~tsx
const content = await screen.findByRole("region", { name: "我的外刊" });
expect(
  content.querySelector('[data-media-placeholder="true"]'),
).not.toBeNull();

await screen.findByRole("heading", { name: "Gardens Above the Street" });
expect(
  container.querySelector(
    '[data-reader-hero="true"] [data-media-placeholder="true"]',
  ),
).not.toBeNull();
expect(screen.getByRole("img", { name: /图片 1/ })).toHaveAttribute(
  "src",
  "/api/v1/editorial/articles/city-gardens/assets/asset-image-1",
);
~~~

- [ ] **Step 2: Run and confirm failure**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/editorial-library-page.test.tsx tests/client/editorial-reader.test.tsx
~~~

- [ ] **Step 3: Add list and reader placeholders**

Render MediaFrame without src for search results and recent article cards. Add a reader 21:9 placeholder with data-reader-hero=true. Keep existing same-origin attachment images and editorialAssetPath behavior intact.

- [ ] **Step 4: Recompose editorial tools**

Keep DOM order search → jobs → content. Search is the primary surface; jobs are compact status cards; article cards contain placeholder, source, title, summary, and reading metadata. Move Toolkit and Article Map after the hero as secondary learning cards. Preserve English-before-Chinese reader order and expression saving.

- [ ] **Step 5: Recompose login and settings**

Login becomes a form surface plus desktop portrait placeholder; hide the placeholder below 768px. Settings groups become white cards, with danger/logout actions isolated. Keep the single main landmark, skip link, access phrase label, disabled state, error recovery, technical-source links, and SessionProvider behavior.

- [ ] **Step 6: Run focused tests**

~~~powershell
npx vitest run --config vitest.client.config.ts tests/client/editorial-library-page.test.tsx tests/client/editorial-reader.test.tsx tests/client/session.test.tsx tests/client/pages.test.tsx tests/client/accessibility.test.tsx
~~~

Expected: PASS, including same-origin asset and delete-confirmation behavior.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/pages/EditorialLibraryPage.tsx web/src/client/components/EditorialReader.tsx web/src/client/pages/EditorialReaderPage.tsx web/src/client/pages/LoginPage.tsx web/src/client/pages/FoundationPage.tsx web/src/client/styles/editorial.css web/src/client/styles/components.css web/tests/client/editorial-library-page.test.tsx web/tests/client/editorial-reader.test.tsx web/tests/client/session.test.tsx web/tests/client/pages.test.tsx
git commit -m "feat: complete editorial card page migration"
~~~

### Task 8: CSS consolidation and responsive verification

**Files:**
- Modify: web/src/client/styles/components.css
- Modify: web/src/client/styles/editorial.css
- Modify: web/src/client/styles/practice.css
- Modify: web/src/client/styles/own-material.css
- Modify: web/src/client/styles/progress.css
- Modify: web/src/client/styles/review.css
- Modify: web/src/client/styles/vocabulary.css
- Create: web/tests/e2e/editorial-layout.spec.ts
- Modify: web/tests/client/design-system.test.tsx

**Interfaces:**
- Consumes all migrated selectors and component markers from Tasks 1–7.
- Produces one canonical definition per migrated component and a verified layout at four target viewports.

- [ ] **Step 1: Add a failing responsive contract test**

Reuse the authenticated API route pattern from foundation.spec.ts.

~~~ts
for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "portrait", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
] as const) {
  test(viewport.name + " uses the editorial card contract", async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockEditorialLayoutApi(page);
    await page.goto("/");
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(251, 251, 249)",
    );
    await expect(page.locator(".surface-card").first()).toHaveCSS(
      "border-radius",
      "8px",
    );
    await expect(
      page.locator('[data-media-placeholder="true"]').first(),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}
~~~

- [ ] **Step 2: Run and confirm at least one viewport fails**

~~~powershell
npx playwright test tests/e2e/editorial-layout.spec.ts
~~~

- [ ] **Step 3: Remove superseded CSS**

For every migrated selector, keep one canonical definition and delete historical overrides. Eliminate page-level black rules from masthead, page header, page sections, library rows, practice landing, review ledgers, progress statistics, vocabulary sections, and editorial sections. Keep #E7E4DE borders only for inputs, tables, answer choices, attachments, focus, and validation.

Audit after each stylesheet:

~~~powershell
rg -n "border-(top|bottom):.*(--ink|#070707|#111)" src/client/styles
~~~

Expected: each remaining result is a reviewed control/table exception, not a page separator.

- [ ] **Step 4: Run complete static and behavior validation**

~~~powershell
npm run typecheck
npm run test:client
npm run test:worker
npm run build
~~~

Expected: all exit 0; build audit finds no secret or unsafe asset.

- [ ] **Step 5: Run all E2E tests**

~~~powershell
npm run test:e2e
~~~

Expected: foundation, learning-loop, and editorial-layout suites PASS.

- [ ] **Step 6: Capture untracked visual QA screenshots**

Start the verified preview and capture desktop states for:

~~~text
/
/practice
/library/practice
/practice/direct:<fixture>
/review
/review/vocabulary
/library/editorial
/library/editorial/<fixture>
/settings
/login
~~~

Also capture the core loop at 390×844. Save under web/.local/visual-qa and keep the folder untracked. Inspect for one-line titles where space permits, stable placeholder ratios, no broken labels, no page-spanning black rules, no excess empty columns, and no horizontal overflow.

- [ ] **Step 7: Commit**

~~~powershell
git add web/src/client/styles web/tests/e2e/editorial-layout.spec.ts web/tests/client/design-system.test.tsx
git commit -m "test: verify editorial card redesign"
~~~

## Final Delivery

- Confirm git status is clean.
- Report exact validation commands and results.
- Link the ten desktop screenshots and core mobile screenshots.
- State explicitly that no image was generated, downloaded, uploaded, or hotlinked.
