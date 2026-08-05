import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  CARD_PHOTOS,
  photoForCardIndex,
  photoForEditorialCard,
  photoForPracticeItem,
  photoForPracticeSet,
  STUDY_PHOTOS,
} from "../../src/client/media/study-photos";

const expectedFiles = [
  "owner-nature-010-car-window-mountains.webp",
  "owner-nature-011-mirror-mountains.webp",
  "owner-nature-012-pink-mountain-plain.webp",
  "owner-nature-014-mountain-reflection.webp",
  "owner-nature-016-pale-winter-shore.webp",
  "owner-nature-020-blue-lake.webp",
  "owner-nature-045-mountain-shadow.webp",
  "owner-nature-046-clouded-peaks.webp",
  "owner-nature-055-garden-church.webp",
  "owner-nature-057-rainy-green-fields.webp",
  "owner-nature-069-warm-clouded-peaks.webp",
  "owner-nature-087-forest-backlight.webp",
  "owner-nature-088-lake-island.webp",
  "owner-nature-091-misty-lake.webp",
  "owner-night-003-stair-light.webp",
  "owner-portrait-074-forest-walk.webp",
  "owner-portrait-155-double-exposure.webp",
  "owner-portrait-156-tree-shadow.webp",
  "owner-street-049-night-stage.webp",
  "owner-street-051-ferry-window.webp",
  "owner-travel-059-forest-stream.webp",
  "owner-travel-060-mountain-through-trees.webp",
  "owner-travel-067-seaside-window.webp",
  "owner-travel-075-aquarium-fish.webp",
  "owner-travel-083-window-profile.webp",
  "owner-travel-104-blue-coast.webp",
  "owner-travel-107-distant-shore.webp",
  "owner-travel-109-wind-turbines-dusk.webp",
  "owner-travel-110-sunset.webp",
  "owner-travel-115-rock-silhouette.webp",
  "owner-travel-117-waterfront.webp",
  "owner-travel-140-wildflowers.webp",
  "owner-travel-143-grazing-sheep.webp",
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
      photoForPracticeItem("website:any", ["writing"]),
    );
    expect(photoForEditorialCard("article-a").src).toMatch(/\.webp$/u);

    for (const photo of CARD_PHOTOS) {
      expect(photo.src).not.toMatch(/^https?:/u);
      expect(photo.alt.trim()).not.toBe("");
      expect(photo.credit).toBe("awoelexuan.com — user-owned photography");
      expect(photo.sourceUrl).toMatch(
        /^https:\/\/storage\.googleapis\.com\/shane-photos\/photos\//u,
      );
      expect(photo.license).toBe(authorization);
    }
  });

  it("keeps every 24-card page free from repeated photography", () => {
    expect(CARD_PHOTOS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(CARD_PHOTOS.map((photo) => photo.src)).size).toBe(
      CARD_PHOTOS.length,
    );

    for (const pageStart of [0, 24, 48, 72, 96]) {
      const pageSources = Array.from({ length: 24 }, (_, index) =>
        photoForCardIndex(pageStart + index, 10).src,
      );
      expect(new Set(pageSources).size).toBe(24);
    }
  });

  it("keeps card photography wide enough for the editorial crop", async () => {
    const directory = resolve(process.cwd(), "src/client/assets/photography");

    for (const photo of CARD_PHOTOS) {
      const filename = photo.src.replace(/[?#].*$/u, "").split("/").at(-1);
      expect(filename).toBeTruthy();
      const metadata = await sharp(resolve(directory, filename!)).metadata();
      expect(metadata.width).toBeTypeOf("number");
      expect(metadata.height).toBeTypeOf("number");
      expect(metadata.width! / metadata.height!).toBeGreaterThanOrEqual(1.3);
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

    for (const photo of CARD_PHOTOS) {
      expect(ledger).toContain(photo.sourceUrl);
      expect(ledger).toContain(photo.credit);
      expect(ledger).toContain(photo.license);
      expect(ledger).toContain(photo.focalPoint);
    }

    expect(ledger).not.toMatch(/Wikimedia|Public Domain|FilmGrab|ShotDeck/u);
  });
});
