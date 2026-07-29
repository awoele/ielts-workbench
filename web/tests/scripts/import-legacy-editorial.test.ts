import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { buildLegacyEditorialPackage } from "../../scripts/import-legacy-editorial.mjs";
import { EditorialReaderDocumentSchema } from "../../src/shared/editorial";

const roots: string[] = [];

function issueHtml(title: string, count = 5): string {
  const entries = Array.from({ length: count }, (_value, index) => `
    <article class="entry" id="p${index + 1}">
      <section class="cell en"><h2>English</h2>English paragraph ${index + 1}.</section>
      <section class="cell zh"><h2>中文</h2>中文段落 ${index + 1}。</section>
      <p class="study-point"><b>Language:</b> 语言 ${index + 1}</p>
      <p class="study-point"><b>Writing:</b> 写作 ${index + 1}</p>
    </article>`).join("");
  return `<!doctype html><title>${title}</title><h1>${title}</h1>
    <section class="learning-kit">
      <article><span>Read</span><h2>阅读</h2><p>先读结构。</p></article>
      <article><span>Write</span><h2>写作</h2><p>再看表达。</p></article>
    </section>
    <div class="section-label"><span class="kicker">Opening</span><span class="section-title">Open the question</span></div>
    ${entries}`;
}

async function fixtureRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "雅思-legacy-editorial-"));
  roots.push(root);
  const files = new Map<string, string | Uint8Array>([
    ["html/cofermentation_bilingual_reader.html", issueHtml("Coffee")],
    ["html/cofermentation_bilingual_reader_mobile_longpage.html", issueHtml("Coffee mobile")],
    ["html/failure_to_commit_bilingual_reader.html", issueHtml("Ambiguity")],
    ["html/failure_to_commit_bilingual_reader_mobile_longpage.html", issueHtml("Ambiguity mobile")],
    ["html/fashion_photographys_ai_reckoning_bilingual_reader.html", issueHtml("Fashion AI")],
    ["html/fashion_photographys_ai_reckoning_bilingual_reader_mobile_longpage.html", issueHtml("Fashion AI mobile")],
  ]);
  for (let index = 1; index <= 4; index += 1) {
    files.set(`assets/cofermentation/${index}.webp`, new Uint8Array([index]));
  }
  for (let index = 1; index <= 7; index += 1) {
    files.set(`assets/fashion_ai_reckoning/${index}.jpg`, new Uint8Array([index]));
  }
  for (let index = 1; index <= 2; index += 1) {
    files.set(`pdf/cofermentation_${index}.pdf`, `%PDF-${index}`);
    files.set(`pdf/fashion_photographys_ai_reckoning_${index}.pdf`, `%PDF-${index}`);
  }
  for (let index = 1; index <= 6; index += 1) {
    files.set(`pdf/failure_to_commit_${index}.pdf`, `%PDF-${index}`);
  }
  for (const [relativePath, body] of files) {
    const path = join(root, relativePath);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("legacy editorial import package", () => {
  it("accounts for paired pages and all private assets without embedding the source path", async () => {
    const root = await fixtureRoot();
    const first = await buildLegacyEditorialPackage(root);
    const second = await buildLegacyEditorialPackage(root);

    expect(first.manifest.inventory).toEqual({
      issues: 3,
      html: 6,
      images: 11,
      pdfs: 10,
    });
    expect(first.manifest).toEqual(second.manifest);
    expect(first.documents.size).toBe(3);
    expect(JSON.stringify(first.manifest)).not.toContain(root);
    expect(first.manifest.issues.every((issue) =>
      issue.source_files.every((file) => file.object_key.startsWith(`editorial/primary/${issue.slug}/`)),
    )).toBe(true);
    for (const document of first.documents.values()) {
      const parsed = EditorialReaderDocumentSchema.parse(JSON.parse(document));
      expect(parsed.schema_version).toBe("editorial-reader.v1");
      expect(parsed.sections.flatMap((section) => section.entries)).toHaveLength(5);
    }
  });

  it("fails closed when a paired mobile page is missing", async () => {
    const root = await fixtureRoot();
    await rm(
      join(root, "html/failure_to_commit_bilingual_reader_mobile_longpage.html"),
    );
    await expect(buildLegacyEditorialPackage(root)).rejects.toThrow(
      /mobile HTML/u,
    );
  });

  it.skipIf(!process.env.LEGACY_EDITORIAL_SOURCE_ROOT)(
    "validates the private live package without copying it into the test tree",
    async () => {
      const live = await buildLegacyEditorialPackage(
        process.env.LEGACY_EDITORIAL_SOURCE_ROOT ?? "",
      );
      expect(live.manifest.inventory).toEqual({
        issues: 3,
        html: 6,
        images: 11,
        pdfs: 10,
      });
      for (const document of live.documents.values()) {
        expect(() =>
          EditorialReaderDocumentSchema.parse(JSON.parse(document)),
        ).not.toThrow();
      }
    },
  );
});
