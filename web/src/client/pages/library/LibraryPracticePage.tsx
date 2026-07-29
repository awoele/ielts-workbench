import type { PracticeIndexSkillFilter } from "../../practice/question-index";
import { usePracticeInventory } from "../../practice/usePracticeInventory";
import { LibraryPracticeBrowser } from "../../components/LibraryPracticeBrowser";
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
}: {
  initialSkill: string | null;
}) {
  const inventory = usePracticeInventory();

  return (
    <div className="page page--library page--library-practice">
      <header className="saved-page-header">
        <h1>练习</h1>
      </header>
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
