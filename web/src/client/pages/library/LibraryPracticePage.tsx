import type { PracticeIndexSkillFilter } from "../../practice/question-index";
import { usePracticeInventory } from "../../practice/usePracticeInventory";
import { LibraryPracticeBrowser } from "../../components/LibraryPracticeBrowser";
import { EditorialSectionHeader } from "../../components/editorial";
import { LibrarySectionNav } from "./LibrarySectionNav";

const practiceSkills: readonly PracticeIndexSkillFilter[] = [
  "all",
  "listening",
  "reading",
  "writing",
  "speaking",
];

export function parsePracticeSkill(
  value: string | null,
): PracticeIndexSkillFilter {
  return practiceSkills.includes(value as PracticeIndexSkillFilter)
    ? (value as PracticeIndexSkillFilter)
    : "all";
}

export function LibraryPracticePage({
  initialSkill,
  focusSearch,
}: {
  initialSkill: string | null;
  focusSearch?: boolean;
}) {
  const inventory = usePracticeInventory();
  const shouldFocusSearch =
    focusSearch ??
    (typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("focus") === "search");

  return (
    <div className="page page--library page--library-practice editorial-index library-index">
      <EditorialSectionHeader
        eyebrow="Practice library"
        title="题库"
        headingLevel={1}
        description="按科目与来源找到下一项练习。"
      />
      <LibrarySectionNav current="practice" />
      <LibraryPracticeBrowser
        items={inventory.items}
        status={inventory.status}
        initialSkill={parsePracticeSkill(initialSkill)}
        focusSearch={shouldFocusSearch}
        onRetry={inventory.retry}
      />
    </div>
  );
}
