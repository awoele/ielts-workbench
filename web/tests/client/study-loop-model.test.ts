import { describe, expect, it } from "vitest";

import type { DevicePracticeRecord } from "../../src/client/practice/device-records";
import type {
  DirectPracticeIndexItem,
  OfficialPracticeIndexItem,
  WebsitePracticeIndexItem,
} from "../../src/client/practice/question-index";
import type { VocabularyCard } from "../../src/client/vocabulary/workspace";
import {
  adaptDeviceAttempt,
  adaptFavoriteIds,
  adaptPracticeIndexItem,
  adaptVocabularyCard,
} from "../../src/client/study-loop/adapters";

const directIndexItem: DirectPracticeIndexItem = {
  id: "direct:original-reading-pocket-wetlands-v1",
  kind: "direct",
  title: "Pocket wetlands",
  skills: ["reading"],
  taskType: "multiple_choice / true_false_not_given",
  sourceLabel: "站内原创",
  questionCount: 12,
  selfCheck: true,
  set: {
    set_id: "original-reading-pocket-wetlands-v1",
    revision: 1,
    slug: "pocket-wetlands",
    title: "Pocket wetlands",
    description: "Repository-authored synthetic practice.",
    exam_variant: "academic",
    skill: "reading",
    source_class: "synthetic",
    public_label: "ORIGINAL PRACTICE",
    duration_seconds: 1_200,
    question_count: 12,
    task_types: ["multiple_choice", "true_false_not_given"],
  },
};

const officialIndexItem: OfficialPracticeIndexItem = {
  id: "official:academic-reading-sample-01",
  kind: "official",
  title: "IELTS Academic Reading Sample",
  skills: ["reading"],
  taskType: "multiple_choice",
  sourceLabel: "IELTS.org",
  questionCount: 4,
  selfCheck: true,
  item: {
    exercise_id: "academic-reading-sample-01",
    title: "IELTS Academic Reading Sample",
    exam_variant: "academic",
    skill: "reading",
    part: "1",
    task_type: "multiple_choice",
    difficulty: "exam_standard",
    duration_seconds: 600,
    question_count: 4,
    source_class: "official_sample",
    marking_mode: "self_review",
    response_schema: {
      fields: [
        {
          field_id: "answers",
          label: "Answers",
          kind: "long_text",
          required: false,
          options: [],
        },
      ],
    },
    content_blocks: [],
    resources: [],
  },
};

const websiteIndexItem: WebsitePracticeIndexItem = {
  id: "website:buddy-paragraph-headings",
  kind: "website",
  title: "Matching Paragraph Headings",
  skills: ["reading"],
  taskType: "matching-headings",
  sourceLabel: "IELTS Buddy",
  questionCount: null,
  selfCheck: true,
  item: {
    id: "buddy-paragraph-headings",
    title: "Matching Paragraph Headings",
    url: "https://www.ieltsbuddy.com/paragraph-headings.html",
    skills: ["reading"],
    taskType: "matching-headings",
    selfCheck: true,
    embedMode: "iframe",
    sourceId: "ielts-buddy",
  },
};

function deviceRecord(
  overrides: Partial<DevicePracticeRecord> = {},
): DevicePracticeRecord {
  return {
    practice_id: "original-reading-pocket-wetlands-v1",
    attempt_id: "attempt-01",
    submitted_at: "2026-07-29T08:00:00.000Z",
    answers: { q1: "PRIVATE-LEARNER-ANSWER" },
    question_results: [
      { question_id: "q1", task_type: "multiple_choice", correct: false },
    ],
    correct: 0,
    total: 1,
    title: "Pocket wetlands",
    skill: "reading",
    marking_mode: "server_marked",
    ...overrides,
  };
}

function vocabularyCard(
  kind: VocabularyCard["kind"],
  overrides: Partial<VocabularyCard> = {},
): VocabularyCard {
  return {
    id: `card-${kind}`,
    material_id: "material-01",
    kind,
    target: kind === "word" ? "mitigate" : "in the long run",
    meaning_en: "Private learner meaning",
    meaning_zh: "私人释义",
    source_excerpt: "Private source excerpt that must not enter the review index.",
    example: "A learner-authored example.",
    collocations: [],
    common_confusion: "",
    recall_prompt: "",
    origin: "manual",
    state: "learning",
    review_count: 2,
    last_reviewed_at: "2026-07-28T08:00:00.000Z",
    created_at: "2026-07-27T08:00:00.000Z",
    updated_at: "2026-07-28T08:00:00.000Z",
    ...overrides,
  };
}

describe("canonical learning-loop adapters", () => {
  it("keeps saved, queued, and Today as separate relations", () => {
    const content = adaptPracticeIndexItem(directIndexItem, {
      savedIds: new Set([directIndexItem.id]),
      queuedIds: new Set([directIndexItem.id]),
    });

    expect(content).toMatchObject({
      contentId: "direct:original-reading-pocket-wetlands-v1",
      kind: "exercise",
      saved: true,
      queued: true,
      href: "/practice/direct%3Aoriginal-reading-pocket-wetlands-v1",
      estimatedMinutes: 20,
    });
    expect(content.capabilities).toContain("answer-sheet");
    expect(adaptFavoriteIds([content.contentId])).toEqual([
      { contentId: content.contentId, savedAt: null },
    ]);
  });

  it("maps official and website rows without copying source content", () => {
    const official = adaptPracticeIndexItem(officialIndexItem, {
      savedIds: new Set(),
      queuedIds: new Set(),
    });
    const website = adaptPracticeIndexItem(websiteIndexItem, {
      savedIds: new Set(),
      queuedIds: new Set(),
    });

    expect(official).toMatchObject({
      kind: "exercise",
      difficulty: "exam_standard",
      estimatedMinutes: 10,
      href: "/practice/official%3Aacademic-reading-sample-01",
    });
    expect(official.capabilities).toContain("source-viewer");
    expect(website).toMatchObject({
      kind: "external",
      difficulty: null,
      estimatedMinutes: null,
      href: "/practice/website%3Abuddy-paragraph-headings",
    });
    expect(website.capabilities).toContain("source-viewer");
    expect(JSON.stringify([official, website])).not.toContain("content_blocks");
    expect(JSON.stringify([official, website])).not.toContain("resources");
    expect(JSON.stringify([official, website])).not.toContain("url");
  });

  it("never puts learner answers into an Attempt summary", () => {
    const summary = adaptDeviceAttempt(deviceRecord());

    expect(summary).toMatchObject({
      attemptId: "attempt-01",
      contentId: "direct:original-reading-pocket-wetlands-v1",
      correct: 0,
      total: 1,
    });
    expect(summary).not.toHaveProperty("answers");
    expect(summary.questionResults[0]).not.toHaveProperty("learnerResponse");
    expect(JSON.stringify(summary)).not.toContain("PRIVATE-LEARNER-ANSWER");
  });

  it("adapts words and longer language as separate review kinds", () => {
    const word = adaptVocabularyCard(vocabularyCard("word"));
    const phrase = adaptVocabularyCard(vocabularyCard("phrase"));
    const sentence = adaptVocabularyCard(vocabularyCard("sentence"));

    expect(word).toMatchObject({
      kind: "vocabulary",
      source: { kind: "material", materialId: "material-01" },
    });
    expect(phrase.kind).toBe("expression");
    expect(sentence.kind).toBe("expression");
    expect(JSON.stringify([word, phrase, sentence])).not.toContain(
      "Private source excerpt",
    );
    expect(JSON.stringify([word, phrase, sentence])).not.toContain("私人释义");
  });

  it("normalizes legacy favorite ids without creating Queue or Today tasks", () => {
    expect(adaptFavoriteIds([" direct:first ", "direct:first", "", "direct:second"])).toEqual([
      { contentId: "direct:first", savedAt: null },
      { contentId: "direct:second", savedAt: null },
    ]);
  });
});
