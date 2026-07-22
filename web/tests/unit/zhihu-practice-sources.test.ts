import { describe, expect, it } from "vitest";

import {
  IELTS_PRACTICE_SKILLS,
  ZHIHU_ARTICLE_URL,
  ZHIHU_PRACTICE_SOURCES,
} from "../../src/client/practice/zhihu-practice-sources";

describe("Zhihu practice source directory", () => {
  it("contains the 12 reviewed sources from the article", () => {
    expect(ZHIHU_ARTICLE_URL).toBe(
      "https://zhuanlan.zhihu.com/p/265752658",
    );
    expect(ZHIHU_PRACTICE_SOURCES).toHaveLength(12);
    expect(ZHIHU_PRACTICE_SOURCES.map((source) => source.id)).toEqual([
      "ielts-org-academic-samples",
      "ielts-exam",
      "ielts-liz",
      "ielts-buddy",
      "ielts-game",
      "ielts-mentor",
      "magoosh-free-practice-test",
      "breaking-news-english",
      "ideas-in-english",
      "bbc-six-minute-english",
      "engvid-ielts",
      "my-english-pages",
    ]);
  });

  it("keeps every entry usable as a typed external source", () => {
    const ids = new Set<string>();
    const urls = new Set<string>();
    const validSkills = new Set<string>(IELTS_PRACTICE_SKILLS);

    for (const source of ZHIHU_PRACTICE_SOURCES) {
      expect(ids.has(source.id)).toBe(false);
      expect(urls.has(source.url)).toBe(false);
      ids.add(source.id);
      urls.add(source.url);

      expect(new URL(source.url).protocol).toBe("https:");
      expect(source.title.trim()).not.toBe("");
      expect(source.owner.trim()).not.toBe("");
      expect(source.note.trim()).not.toBe("");
      expect(source.skills.length).toBeGreaterThan(0);
      expect(new Set(source.skills).size).toBe(source.skills.length);
      expect(source.skills.every((skill) => validSkills.has(skill))).toBe(true);
      expect(typeof source.selfCheck).toBe("boolean");
    }
  });

  it("uses the current destination for the retired IELTS-Exam.net domain", () => {
    const source = ZHIHU_PRACTICE_SOURCES.find(
      (candidate) => candidate.id === "ielts-exam",
    );

    expect(source?.url).toBe("https://www.ielts-writing.info/EXAM/");
  });
});
