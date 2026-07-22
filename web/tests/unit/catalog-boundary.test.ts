import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { parseCatalog } from "../../src/shared/catalog";
import {
  isCanonicalIeltsCdnUrl,
  officialPublicAllowlist,
} from "../../src/shared/official-catalog-policy";

const catalogPath = resolve(process.cwd(), "content/catalog.v1.json");
const sourceCatalogPath = resolve(
  process.cwd(),
  "../data/source-catalogs/ielts-org-academic-samples-2023.v1.json",
);
const forbiddenKeys = new Set([
  "exact_key",
  "accepted",
  "answer_refs",
  "relative_path",
  "filesystem_path",
  "local_path",
  "transcript",
  "learner_notes",
]);

function collectForbiddenKeys(value: unknown, path = "$"): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      collectForbiddenKeys(entry, `${path}[${index}]`),
    );
  }

  if (value === null || typeof value !== "object") {
    return [];
  }

  return Object.entries(value).flatMap(([key, entry]) => [
    ...(forbiddenKeys.has(key) ? [`${path}.${key}`] : []),
    ...collectForbiddenKeys(entry, `${path}.${key}`),
  ]);
}

describe("public catalog boundary", () => {
  it("contains exactly the expected safe four-skill inventory", () => {
    const raw: unknown = JSON.parse(readFileSync(catalogPath, "utf8"));
    const catalog = parseCatalog(raw);

    expect(catalog.schema_version).toBe("catalog.v1");
    expect(catalog.items).toHaveLength(33);
    expect(new Set(catalog.items.map((item) => item.exercise_id)).size).toBe(33);
    expect(
      Object.fromEntries(
        ["listening", "reading", "writing", "speaking"].map((skill) => [
          skill,
          catalog.items.filter((item) => item.skill === skill).length,
        ]),
      ),
    ).toEqual({ listening: 9, reading: 14, writing: 6, speaking: 4 });
    expect(collectForbiddenKeys(raw)).toEqual([]);
  });

  it("publishes full original synthetic prompts without public answer keys", () => {
    const catalog = parseCatalog(JSON.parse(readFileSync(catalogPath, "utf8")));
    const synthetic = catalog.items.filter(
      (item) => item.source_class === "synthetic",
    );

    expect(synthetic).toHaveLength(4);
    for (const item of synthetic) {
      expect(item.content_blocks.length).toBeGreaterThan(0);
      expect(item.response_schema.fields.length).toBeGreaterThan(0);
      expect(item.resources).toEqual([]);
    }
  });

  it("publishes only locators and generic response fields for official items", () => {
    const catalog = parseCatalog(JSON.parse(readFileSync(catalogPath, "utf8")));
    const official = catalog.items.filter(
      (item) => item.source_class === "official_sample",
    );

    expect(official).toHaveLength(29);
    for (const item of official) {
      expect(["self_review", "coach_review"]).toContain(item.marking_mode);
      expect(item.content_blocks).toEqual([]);
      expect(item.resources.length).toBeGreaterThan(0);
      expect(item.response_schema.fields.length).toBeGreaterThan(0);
      expect(item.response_schema.fields.every((field) => field.options.length === 0)).toBe(
        true,
      );

      for (const resource of item.resources) {
        const url = new URL(resource.url);
        expect(url.protocol).toBe("https:");
        expect(["ielts.org", "www.ielts.org"]).toContain(url.hostname);
        if (resource.page_start !== undefined) {
          expect(resource.page_start).toBeGreaterThanOrEqual(1);
          expect(resource.page_end).toBeGreaterThanOrEqual(resource.page_start);
        }
      }

      expect(
        item.resources.some((resource) => resource.page_start !== undefined),
      ).toBe(true);
    }
  });

  it("pins every official resource to the reviewed source-catalog entry", () => {
    const sourceCatalog = JSON.parse(readFileSync(sourceCatalogPath, "utf8")) as {
      assets: Array<{
        asset_id: string;
        url: string;
        media_type: string;
        role: string;
      }>;
    };
    const sourceById = new Map(
      sourceCatalog.assets.map((asset) => [asset.asset_id, asset]),
    );

    expect(Object.keys(officialPublicAllowlist.exercises)).toHaveLength(29);
    expect(Object.keys(officialPublicAllowlist.exercise_resources)).toHaveLength(
      29,
    );
    expect(Object.keys(officialPublicAllowlist.resources)).toHaveLength(18);
    for (const [assetId, expected] of Object.entries(
      officialPublicAllowlist.resources,
    )) {
      const source = sourceById.get(assetId);
      expect(source).toBeDefined();
      expect([source?.url, source?.media_type, source?.role]).toEqual(expected);
    }
  });

  it.each([
    "https://ielts.org:444/cdn/file.pdf",
    "https://reader:secret@ielts.org/cdn/file.pdf",
    "https://www.ielts.org/cdn/file.pdf",
    "https://ielts.org/not-cdn/file.pdf",
    "https://ielts.org/cdn/file.pdf?next=1",
    "https://ielts.org/cdn/file.pdf#page=2",
    "https://ielts.org/cdn/%66ile.pdf",
  ])("rejects non-canonical official URL %s", (url) => {
    expect(isCanonicalIeltsCdnUrl(url)).toBe(false);
  });

  it("rejects unreviewed URLs even when another official asset allows them", () => {
    const raw = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      items: Array<{
        source_class: string;
        resources: Array<{ url: string }>;
      }>;
    };
    const official = raw.items.filter(
      (item) => item.source_class === "official_sample",
    );
    official[0].resources[0].url = official[1].resources[1].url;

    expect(() => parseCatalog(raw)).toThrow(/reviewed allowlist/i);
  });

  it("rejects a valid-looking but incorrect official page locator", () => {
    const raw = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      items: Array<{
        source_class: string;
        resources: Array<{ page_start?: number; page_end?: number }>;
      }>;
    };
    const official = raw.items.find(
      (item) => item.source_class === "official_sample",
    );
    expect(official?.resources[0].page_start).toBeDefined();
    official!.resources[0].page_start! += 1;
    official!.resources[0].page_end! += 1;

    expect(() => parseCatalog(raw)).toThrow(/page locators must exactly match/i);
  });

  it.each([
    ["title", (item: Record<string, unknown>) => (item.title = "Leaked prompt")],
    [
      "label",
      (item: Record<string, unknown>) => {
        const response = item.response_schema as {
          fields: Array<Record<string, unknown>>;
        };
        response.fields[0].label = "Leaked answer";
      },
    ],
    [
      "options",
      (item: Record<string, unknown>) => {
        const response = item.response_schema as {
          fields: Array<Record<string, unknown>>;
        };
        response.fields[0].options = ["Leaked answer"];
      },
    ],
  ])("rejects polluted official %s metadata", (_field, mutate) => {
    const raw = JSON.parse(readFileSync(catalogPath, "utf8")) as {
      items: Array<Record<string, unknown>>;
    };
    const official = raw.items.find(
      (item) => item.source_class === "official_sample",
    );
    expect(official).toBeDefined();
    mutate(official!);

    expect(() => parseCatalog(raw)).toThrow();
  });

  it("uses strict schemas at every public contract level", () => {
    const valid: unknown = JSON.parse(readFileSync(catalogPath, "utf8"));
    expect(() =>
      parseCatalog({ ...(valid as object), unexpected: true }),
    ).toThrow();

    const withUnknownItem = structuredClone(valid) as {
      items: Array<Record<string, unknown>>;
    };
    withUnknownItem.items[0].unexpected = true;
    expect(() => parseCatalog(withUnknownItem)).toThrow();

    const withUnknownField = structuredClone(valid) as {
      items: Array<{ response_schema: { fields: Array<Record<string, unknown>> } }>;
    };
    withUnknownField.items[0].response_schema.fields[0].unexpected = true;
    expect(() => parseCatalog(withUnknownField)).toThrow();
  });
});
