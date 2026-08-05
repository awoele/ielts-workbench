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
  "owner-nature-014-mountain-reflection.webp",
  "owner-nature-020-blue-lake.webp",
  "owner-night-003-stair-light.webp",
  "owner-portrait-074-forest-walk.webp",
  "owner-portrait-155-double-exposure.webp",
  "owner-portrait-156-tree-shadow.webp",
  "owner-travel-067-seaside-window.webp",
  "owner-travel-083-window-profile.webp",
  "owner-travel-110-sunset.webp",
  "owner-travel-117-waterfront.webp",
] as const;

const authorization =
  "User-owned; authorized for IELTS Workbench on 2026-08-05";

describe("study photography", () => {
  it("keeps the authorized set as lightweight local WebP files", () => {
    const directory = resolve(process.cwd(), "src/client/assets/photography");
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

  it("maps core study surfaces without hotlinking the source images", () => {
    expect(photoForPracticeSet("original-reading-coastal-drones-v1")).toBe(
      STUDY_PHOTOS.coast,
    );
    expect(photoForPracticeItem("website:any", ["writing"])).toBe(
      STUDY_PHOTOS.writing,
    );
    expect(photoForEditorialCard("article-a").src).toMatch(/\.webp$/u);

    for (const photo of Object.values(STUDY_PHOTOS)) {
      expect(photo.src).not.toMatch(/^https?:/u);
      expect(photo.alt.trim()).not.toBe("");
      expect(photo.credit).toBe("awoelexuan.com — user-owned photography");
      expect(photo.sourceUrl).toMatch(
        /^https:\/\/storage\.googleapis\.com\/shane-photos\/photos\//u,
      );
      expect(photo.license).toBe(authorization);
    }
  });

  it("records the owner's authorization and every original image URL", () => {
    const ledger = readFileSync(
      resolve(process.cwd(), "docs/photography-licenses.md"),
      "utf8",
    );

    expect(ledger).toContain("https://awoelexuan.com/");
    expect(ledger).toContain(authorization);
    expect(ledger).toContain("Downloaded 2026-08-05");
    expect(ledger).toContain("metadata stripped");

    for (const photo of Object.values(STUDY_PHOTOS)) {
      expect(ledger).toContain(photo.sourceUrl);
      expect(ledger).toContain(photo.credit);
      expect(ledger).toContain(photo.license);
      expect(ledger).toContain(photo.focalPoint);
    }

    expect(ledger).not.toMatch(/Wikimedia|Public Domain|FilmGrab|ShotDeck/u);
  });
});
