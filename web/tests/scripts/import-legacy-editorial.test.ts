import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildLegacyEditorialImportRequests,
  buildLegacyEditorialPackage,
  uploadLegacyEditorialPackage,
} from "../../scripts/import-legacy-editorial.mjs";
import {
  EditorialImportRequestSchema,
  EditorialReaderDocumentSchema,
} from "../../src/shared/editorial";

const roots: string[] = [];
const LEGACY_GENERATED_AT_FOR_TEST = "2026-07-29T00:00:00.000Z";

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
    expect(first.sourceFilesByObjectKey).toBeInstanceOf(Map);
    expect(first.sourceFilesByObjectKey.size).toBe(27);
    expect(JSON.stringify(first)).not.toContain("sourceFilesByObjectKey");
    expect(JSON.stringify(first.manifest)).not.toContain(root);
    expect(first.manifest.issues.every((issue) =>
      issue.source_files.every((file) => file.object_key.startsWith(`editorial/primary/${issue.slug}/`)),
    )).toBe(true);
    for (const document of first.documents.values()) {
      const parsed = EditorialReaderDocumentSchema.parse(JSON.parse(document));
      expect(parsed.schema_version).toBe("editorial-reader.v1");
      expect(parsed.sections.flatMap((section) => section.entries)).toHaveLength(5);
    }

    const requests = buildLegacyEditorialImportRequests(first);
    expect(requests).toHaveLength(3);
    expect(requests.flatMap((request) => request.assets)).toHaveLength(27);
    for (const request of requests) {
      const parsed = EditorialImportRequestSchema.parse(request);
      expect(JSON.stringify(parsed.document)).toBe(JSON.stringify(request.document));
    }
    expect(
      requests.flatMap((request) => request.assets).every((asset) =>
        /^[A-Za-z0-9][A-Za-z0-9:._-]*$/u.test(asset.id)),
    ).toBe(true);
    expect(
      requests
        .flatMap((request) => request.assets)
        .filter((asset) => asset.content_type === "text/html")
        .every((asset) => asset.kind === "attachment"),
    ).toBe(true);
  });

  it("uploads private source files with integrity checks and safely reruns", async () => {
    const root = await fixtureRoot();
    const editorialPackage = await buildLegacyEditorialPackage(root);
    const stored = new Map<string, Uint8Array>();
    const uploadAttempts = new Map<string, number>();
    const imports: Array<Record<string, unknown>> = [];
    let loginCount = 0;
    let injectedTransientFailure = false;
    const googleAccessToken = "test-google-access-token";
    const accessPhrase = "test-site-access-phrase";

    const fetchImpl = vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      if (url.hostname === "storage.googleapis.com") {
        expect(headers.get("authorization")).toBe(`Bearer ${googleAccessToken}`);
        if (url.pathname.startsWith("/upload/storage/v1/")) {
          const objectKey = url.searchParams.get("name") ?? "";
          const body = init?.body;
          if (!(body instanceof Uint8Array)) throw new Error("Expected binary upload body.");
          uploadAttempts.set(objectKey, (uploadAttempts.get(objectKey) ?? 0) + 1);
          if (!injectedTransientFailure) {
            injectedTransientFailure = true;
            return new Response("temporary", { status: 503 });
          }
          if (stored.has(objectKey)) return new Response(null, { status: 412 });
          stored.set(objectKey, new Uint8Array(body));
          return Response.json({ name: objectKey, size: String(body.byteLength) });
        }
        const encodedObjectKey = url.pathname.split("/o/")[1] ?? "";
        const objectKey = decodeURIComponent(encodedObjectKey);
        const body = stored.get(objectKey);
        if (body === undefined) return new Response(null, { status: 404 });
        return new Response(body);
      }

      expect(url.origin).toBe("https://ielts.example");
      expect(headers.get("origin")).toBe("https://ielts.example");
      if (url.pathname === "/api/v1/auth/login") {
        loginCount += 1;
        expect(JSON.parse(String(init?.body))).toEqual({ access_phrase: accessPhrase });
        return new Response(null, {
          status: 204,
          headers: { "Set-Cookie": "__Host-ielts_session=private; Path=/; Secure" },
        });
      }
      if (url.pathname === "/api/v1/editorial/imports") {
        expect(headers.get("cookie")).toBe("__Host-ielts_session=private");
        const request = JSON.parse(String(init?.body)) as {
          document: { article_slug: string; title_en: string; title_zh: string; source: { url: string; publisher: string } };
          assets: unknown[];
        };
        imports.push(request as unknown as Record<string, unknown>);
        return Response.json({
          schema_version: "editorial-import.v1",
          article: {
            slug: request.document.article_slug,
            title_en: request.document.title_en,
            title_zh: request.document.title_zh,
            source_url: request.document.source.url,
            source_name: request.document.source.publisher,
            status: "ready",
            generated_at: LEGACY_GENERATED_AT_FOR_TEST,
            updated_at: LEGACY_GENERATED_AT_FOR_TEST,
          },
          assets: request.assets,
          document_sha256: createHash("sha256")
            .update(JSON.stringify(request.document))
            .digest("hex"),
          imported_at: LEGACY_GENERATED_AT_FOR_TEST,
        });
      }
      return new Response(null, { status: 404 });
    });

    const options = {
      endpoint: "https://ielts.example",
      bucket: "private-editorial-test",
      googleAccessToken,
      accessPhrase,
      fetchImpl,
      sleep: async () => undefined,
    };
    const first = await uploadLegacyEditorialPackage(editorialPackage, options);
    const second = await uploadLegacyEditorialPackage(editorialPackage, options);

    expect(first).toMatchObject({ uploaded_files: 27, imported_issues: 3 });
    expect(second).toMatchObject({ uploaded_files: 27, imported_issues: 3 });
    expect(stored.size).toBe(27);
    expect(loginCount).toBe(2);
    expect(imports).toHaveLength(6);
    expect([...uploadAttempts.values()].reduce((sum, count) => sum + count, 0)).toBe(55);
    expect(fetchImpl.mock.calls.map(([url]) => String(url)).join("\n"))
      .not.toContain(googleAccessToken)
      .not.toContain(accessPhrase);
  });

  it("fails before cloud mutation when a packaged source file changes", async () => {
    const root = await fixtureRoot();
    const editorialPackage = await buildLegacyEditorialPackage(root);
    const sourceFile = editorialPackage.manifest.issues[0]?.source_files[0];
    if (sourceFile === undefined) throw new Error("Fixture did not produce a source file.");
    const sourcePath = editorialPackage.sourceFilesByObjectKey.get(sourceFile.object_key);
    if (sourcePath === undefined) throw new Error("Fixture source map is incomplete.");
    await writeFile(sourcePath, "changed-after-package");
    const fetchImpl = vi.fn();

    await expect(
      uploadLegacyEditorialPackage(editorialPackage, {
        endpoint: "https://ielts.example",
        bucket: "private-editorial-test",
        googleAccessToken: "test-google-access-token",
        accessPhrase: "test-site-access-phrase",
        fetchImpl,
        sleep: async () => undefined,
      }),
    ).rejects.toThrow(/Private source changed after packaging/u);
    expect(fetchImpl).not.toHaveBeenCalled();
  }, 10_000);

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
