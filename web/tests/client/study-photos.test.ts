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
  "unsplash-01-misty-peaks.webp",
  "unsplash-02-dark-dunes.webp",
  "unsplash-03-blue-mist-lake.webp",
  "unsplash-04-faroe-coast.webp",
  "unsplash-05-storm-island.webp",
  "unsplash-06-red-mountains.webp",
  "unsplash-07-muted-rocky-coast.webp",
  "unsplash-08-silver-coast.webp",
  "unsplash-09-autumn-road.webp",
  "unsplash-10-shadow-building.webp",
  "unsplash-11-white-stairwell.webp",
  "unsplash-12-concrete-windows.webp",
  "unsplash-13-sunlit-lobby.webp",
  "unsplash-14-industrial-room.webp",
  "unsplash-15-brutalist-room.webp",
  "unsplash-16-white-interior.webp",
  "unsplash-17-foggy-night-street.webp",
  "unsplash-18-window-light.webp",
  "unsplash-19-film-light-leak.webp",
  "unsplash-20-lonely-tower.webp",
  "unsplash-21-horizontal-light.webp",
  "unsplash-22-mountain-plane.webp",
  "unsplash-23-field-house.webp",
  "unsplash-24-beach-fence.webp",
] as const;

describe("study photography", () => {
  it("keeps the curated Unsplash set as lightweight local WebP files", () => {
    const directory = resolve(process.cwd(), "src/client/assets/photography");
    const ledger = readFileSync(
      resolve(process.cwd(), "docs/unsplash-photography.md"),
      "utf8",
    );
    const availableFiles = new Set(readdirSync(directory));

    for (const file of expectedFiles) {
      expect(availableFiles.has(file)).toBe(true);
      const path = resolve(directory, file);
      const header = readFileSync(path).subarray(0, 12);
      expect(header.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(header.subarray(8, 12).toString("ascii")).toBe("WEBP");
      expect(statSync(path).size).toBeLessThan(350 * 1024);
      expect(ledger).toContain(`\`${file}\``);
    }
  });

  it("maps core study surfaces without hotlinking source images", () => {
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
      expect(photo.credit).toMatch(/^Photo by .+ on Unsplash$/u);
      expect(photo.sourceUrl).toMatch(/^https:\/\/unsplash\.com\/photos\//u);
      expect(photo.license).toBe("Unsplash License");
    }
  });

  it("keeps every 24-card page free from repeated photography", () => {
    expect(CARD_PHOTOS).toHaveLength(24);
    expect(new Set(CARD_PHOTOS.map((photo) => photo.src)).size).toBe(24);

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

  it("records every photographer, source page, transform, and license", () => {
    const ledger = readFileSync(
      resolve(process.cwd(), "docs/unsplash-photography.md"),
      "utf8",
    );

    expect(ledger).toContain("https://unsplash.com/license");
    expect(ledger).toContain("Downloaded 2026-08-16");
    expect(ledger).toContain("metadata stripped");

    for (const photo of CARD_PHOTOS) {
      expect(ledger).toContain(photo.sourceUrl);
      expect(ledger).toContain(photo.credit);
      expect(ledger).toContain(photo.license);
      expect(ledger).toContain(photo.focalPoint);
    }
  });
});
