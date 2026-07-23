import { describe, expect, it } from "vitest";

import {
  LIVE_PRACTICE_ITEMS,
  getLivePracticeItemOwner,
} from "../../src/client/practice/live-practice-items";
import {
  IELTS_PRACTICE_SKILLS,
  ZHIHU_PRACTICE_SOURCES,
} from "../../src/client/practice/zhihu-practice-sources";
import { DOCUMENT_CONTENT_SECURITY_POLICY } from "../../src/worker/http/security-headers";

describe("live practice item directory", () => {
  it("contains exactly 85 reviewed direct practice pages", () => {
    expect(LIVE_PRACTICE_ITEMS).toHaveLength(85);
  });

  it("keeps IDs and HTTPS URLs unique", () => {
    const ids = LIVE_PRACTICE_ITEMS.map((item) => item.id);
    const urls = LIVE_PRACTICE_ITEMS.map((item) => item.url);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(urls).size).toBe(urls.length);

    for (const item of LIVE_PRACTICE_ITEMS) {
      expect(new URL(item.url).protocol).toBe("https:");
    }
  });

  it("only refers to reviewed Zhihu-derived sources and derives owners", () => {
    const sourcesById = new Map(
      ZHIHU_PRACTICE_SOURCES.map((source) => [source.id, source]),
    );

    for (const item of LIVE_PRACTICE_ITEMS) {
      const source = sourcesById.get(item.sourceId);

      expect(source).toBeDefined();
      expect(getLivePracticeItemOwner(item)).toBe(source?.owner);
    }
  });

  it("keeps the reviewed iframe and external-only split", () => {
    expect(
      LIVE_PRACTICE_ITEMS.filter((item) => item.embedMode === "iframe"),
    ).toHaveLength(75);
    expect(
      LIVE_PRACTICE_ITEMS.filter((item) => item.embedMode === "external"),
    ).toHaveLength(10);
  });

  it("keeps every iframe origin inside the production CSP", () => {
    const frameOrigins = new Set(
      LIVE_PRACTICE_ITEMS.filter((item) => item.embedMode === "iframe").map(
        (item) => new URL(item.url).origin,
      ),
    );

    for (const origin of frameOrigins) {
      expect(DOCUMENT_CONTENT_SECURITY_POLICY).toContain(origin);
    }
  });

  it("covers every IELTS skill", () => {
    const coveredSkills = new Set(
      LIVE_PRACTICE_ITEMS.flatMap((item) => item.skills),
    );

    expect([...IELTS_PRACTICE_SKILLS].every((skill) => coveredSkills.has(skill)))
      .toBe(true);
  });
});
