import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  photoForEditorialCard,
  photoForPracticeItem,
  photoForPracticeSet,
  STUDY_PHOTOS,
} from "../../src/client/media/study-photos";

const expectedFiles = [
  "editorial-night-city.webp",
  "library-architecture.webp",
  "login-road.webp",
  "reading-coast.webp",
  "skill-listening.webp",
  "skill-reading.webp",
  "skill-speaking.webp",
  "skill-writing.webp",
  "today-focus.webp",
  "vocabulary-notebook.webp",
] as const;

describe("study photography", () => {
  it("keeps a documented, lightweight local WebP set", () => {
    const directory = resolve(
      process.cwd(),
      "src/client/assets/photography",
    );
    const ledger = readFileSync(
      resolve(process.cwd(), "docs/photography-licenses.md"),
      "utf8",
    );

    expect(readdirSync(directory).sort()).toEqual([...expectedFiles].sort());
    for (const file of expectedFiles) {
      const path = resolve(directory, file);
      const header = readFileSync(path).subarray(0, 12);
      expect(header.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(header.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(statSync(path).size).toBeLessThan(350 * 1024);
      expect(ledger).toContain(`\`${file}\``);
    }
  });

  it("maps core study surfaces without external image URLs", () => {
    expect(photoForPracticeSet("original-reading-coastal-drones-v1")).toBe(
      STUDY_PHOTOS.coast,
    );
    expect(photoForPracticeItem("website:any", ["writing"])).toBe(
      STUDY_PHOTOS.writing,
    );
    expect(photoForEditorialCard("article-a").src).toMatch(/\.webp$/u);

    for (const photo of Object.values(STUDY_PHOTOS)) {
      expect(photo.src).not.toMatch(/^https?:/u);
      expect(photo.alt).toBe("");
    }
  });
});
