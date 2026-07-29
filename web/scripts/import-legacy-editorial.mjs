import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SOURCE_ROOT = "D:/Documents/随便/output";
const LEGACY_GENERATED_AT = "2026-07-29T00:00:00.000Z";

const ISSUE_DEFINITIONS = [
  {
    slug: "co-fermentation-processing",
    desktop: "html/cofermentation_bilingual_reader.html",
    mobile: "html/cofermentation_bilingual_reader_mobile_longpage.html",
    assetDirectory: "assets/cofermentation",
    pdfPrefix: "cofermentation_",
    sourceUrl:
      "https://perfectdailygrind.com/2026/07/how-will-coffee-processing-change-from-co-fermentation/",
    publisher: "Perfect Daily Grind",
    author: "Harry Sutton",
    publishedAt: "2026-07-08T00:00:00.000Z",
  },
  {
    slug: "age-of-ambiguity",
    desktop: "html/failure_to_commit_bilingual_reader.html",
    mobile: "html/failure_to_commit_bilingual_reader_mobile_longpage.html",
    assetDirectory: null,
    pdfPrefix: "failure_to_commit_",
    sourceUrl: "https://www.twincities.com/author/pioneer-press/",
    publisher: "Pioneer Press",
    author: "Pioneer Press",
    publishedAt: null,
  },
  {
    slug: "fashion-photography-ai-reckoning",
    desktop:
      "html/fashion_photographys_ai_reckoning_bilingual_reader.html",
    mobile:
      "html/fashion_photographys_ai_reckoning_bilingual_reader_mobile_longpage.html",
    assetDirectory: "assets/fashion_ai_reckoning",
    pdfPrefix: "fashion_photographys_ai_reckoning_",
    sourceUrl:
      "https://aperture.org/editorial/fashion-photographys-ai-reckoning/",
    publisher: "Aperture",
    author: "Max Lakin",
    publishedAt: "2026-01-23T00:00:00.000Z",
  },
];

const CONTENT_TYPES = new Map([
  [".html", "text/html"],
  [".pdf", "application/pdf"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

function decodeEntities(value) {
  return value
    .replace(/&#(\d+);/gu, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([a-f0-9]+);/giu, (_match, code) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

function textFromHtml(value) {
  return decodeEntities(
    value
      .replace(/<br\s*\/?\s*>/giu, " ")
      .replace(/<[^>]+>/gu, " ")
      .replace(/\s+/gu, " ")
      .trim(),
  );
}

function matchText(value, pattern, fallback = "") {
  const match = pattern.exec(value);
  pattern.lastIndex = 0;
  return match?.[1] === undefined ? fallback : textFromHtml(match[1]);
}

function sourceTitle(html) {
  return (
    matchText(html, /<h1[^>]*>([\s\S]*?)<\/h1>/iu) ||
    matchText(html, /<title[^>]*>([\s\S]*?)<\/title>/iu) ||
    "Legacy editorial issue"
  );
}

function toolkitFrom(html) {
  const container = /<section class="learning-kit"[^>]*>([\s\S]*?)<\/section>/iu.exec(
    html,
  )?.[1];
  if (container === undefined) return [];
  const items = [];
  for (const match of container.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/giu)) {
    const body = match[1] ?? "";
    const label = matchText(body, /<span[^>]*>([\s\S]*?)<\/span>/iu);
    const title = matchText(body, /<h2[^>]*>([\s\S]*?)<\/h2>/iu);
    const note = matchText(body, /<p[^>]*>([\s\S]*?)<\/p>/iu);
    if (label && title && note) {
      items.push({
        id: `toolkit-${items.length + 1}`,
        label_en: label,
        title_zh: title,
        body_zh: note,
      });
    }
  }
  return items;
}

function entryFrom(articleHtml, fallbackIndex) {
  const id =
    /<article class="entry"[^>]*\bid="([A-Za-z0-9:._-]+)"/iu.exec(
      articleHtml,
    )?.[1] ?? `entry-${fallbackIndex}`;
  const english =
    /<section class="cell en"[^>]*>([\s\S]*?)<\/section>/iu.exec(
      articleHtml,
    )?.[1] ?? "";
  const chinese =
    /<section class="cell zh"[^>]*>([\s\S]*?)<\/section>/iu.exec(
      articleHtml,
    )?.[1] ?? "";
  const language =
    /<p class="study-point"[^>]*>\s*<b>Language:<\/b>([\s\S]*?)<\/p>/iu.exec(
      articleHtml,
    )?.[1] ?? "语言要点见原学习稿。";
  const writing =
    /<p class="study-point"[^>]*>\s*<b>Writing:<\/b>([\s\S]*?)<\/p>/iu.exec(
      articleHtml,
    )?.[1] ?? "写作要点见原学习稿。";
  const learningTextEn = textFromHtml(english.replace(/<h2[^>]*>[\s\S]*?<\/h2>/iu, ""));
  const learningTextZh = textFromHtml(chinese.replace(/<h2[^>]*>[\s\S]*?<\/h2>/iu, ""));
  if (!learningTextEn || !learningTextZh) {
    throw new Error(`Legacy editorial entry ${id} is missing a bilingual pair.`);
  }
  return {
    id,
    learning_text_en: learningTextEn,
    learning_text_zh: learningTextZh,
    source_excerpt: null,
    language_note_zh: textFromHtml(language),
    writing_note_zh: textFromHtml(writing),
  };
}

function sectionsFrom(html) {
  const labels = [...html.matchAll(/<div class="section-label"[^>]*>([\s\S]*?)<\/div>/giu)];
  const sections = [];
  for (const [index, label] of labels.entries()) {
    const start = (label.index ?? 0) + label[0].length;
    const end = labels[index + 1]?.index ?? html.indexOf("<section class=\"bottom-study\"", start);
    const slice = html.slice(start, end === -1 ? undefined : end);
    const entries = [...slice.matchAll(/<article class="entry"[\s\S]*?<\/article>/giu)].map(
      (match, entryIndex) => entryFrom(match[0], entryIndex + 1),
    );
    if (entries.length === 0) continue;
    const labelHtml = label[1] ?? "";
    const kicker = matchText(
      labelHtml,
      /<span class="kicker"[^>]*>([\s\S]*?)<\/span>/iu,
      `Section ${index + 1}`,
    );
    const heading = matchText(
      labelHtml,
      /<span class="section-title"[^>]*>([\s\S]*?)<\/span>/iu,
      kicker,
    );
    sections.push({
      id: `section-${index + 1}`,
      kicker_en: kicker,
      heading_en: heading,
      heading_zh: `第 ${index + 1} 部分 · ${kicker}`,
      entries,
    });
  }

  if (sections.length > 0) return sections;
  const entries = [...html.matchAll(/<article class="entry"[\s\S]*?<\/article>/giu)].map(
    (match, index) => entryFrom(match[0], index + 1),
  );
  const size = Math.max(1, Math.ceil(entries.length / 5));
  for (let index = 0; index < entries.length; index += size) {
    const number = sections.length + 1;
    sections.push({
      id: `section-${number}`,
      kicker_en: `Section ${number}`,
      heading_en: `Reading section ${number}`,
      heading_zh: `第 ${number} 部分`,
      entries: entries.slice(index, index + size),
    });
  }
  return sections;
}

function buildReaderDocument(definition, html) {
  const title = sourceTitle(html);
  const toolkit = toolkitFrom(html);
  const safeToolkit =
    toolkit.length >= 2
      ? toolkit.slice(0, 8)
      : [
          {
            id: "toolkit-1",
            label_en: "Structure",
            title_zh: "先看文章结构",
            body_zh: "先识别文章如何提出问题、展开证据并收束观点。",
          },
          {
            id: "toolkit-2",
            label_en: "Language",
            title_zh: "再看语言选择",
            body_zh: "阅读每段后对照语言与写作提示。",
          },
        ];
  const sections = sectionsFrom(html);
  if (sections.length < 1 || sections.length > 8) {
    throw new Error(`${definition.slug} produced an invalid section count.`);
  }
  return {
    schema_version: "editorial-reader.v1",
    article_slug: definition.slug,
    source: {
      title,
      url: definition.sourceUrl,
      canonical_url: definition.sourceUrl,
      publisher: definition.publisher,
      author: definition.author,
      published_at: definition.publishedAt,
      citation: `${definition.author}, “${title}”, ${definition.publisher}.`,
    },
    title_en: title,
    title_zh: `外刊精读：${title}`,
    dek_zh: safeToolkit[0].body_zh,
    baseline_band: 6,
    level_note_zh: "保留原项目的双语段落、语言提示与写作提示。",
    toolkit: safeToolkit,
    sections,
    article_map: sections.map((section) => ({
      section_id: section.id,
      role_zh: `第 ${section.id.replace("section-", "")} 部分`,
      key_point_zh: section.heading_zh,
    })),
    expression_bank: [],
    generated_at: LEGACY_GENERATED_AT,
  };
}

async function filesBelow(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesBelow(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

function portableRelative(root, path) {
  return relative(root, path).split(sep).join("/");
}

function safeObjectTail(value) {
  return value
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._/-]+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^[-/]+|[-/]+$/gu, "");
}

async function fileRecord(sourceRoot, path, slug, role) {
  const body = await readFile(path);
  const relativePath = portableRelative(sourceRoot, path);
  const contentType = CONTENT_TYPES.get(extname(path).toLowerCase());
  if (contentType === undefined) throw new Error(`Unsupported legacy file: ${relativePath}`);
  return {
    relative_path: relativePath,
    role,
    content_type: contentType,
    byte_size: body.byteLength,
    sha256: createHash("sha256").update(body).digest("hex"),
    object_key: `editorial/primary/${slug}/legacy/${safeObjectTail(relativePath)}`,
  };
}

async function assertFile(path, label) {
  try {
    const metadata = await stat(path);
    if (!metadata.isFile()) throw new Error();
  } catch {
    throw new Error(`Missing ${label}: ${path}`);
  }
}

export async function buildLegacyEditorialPackage(rawSourceRoot) {
  const sourceRoot = resolve(rawSourceRoot);
  const allFiles = await filesBelow(sourceRoot);
  const issues = [];
  const documents = new Map();

  for (const definition of ISSUE_DEFINITIONS) {
    const desktopPath = resolve(sourceRoot, definition.desktop);
    const mobilePath = resolve(sourceRoot, definition.mobile);
    await assertFile(desktopPath, `${definition.slug} desktop HTML`);
    await assertFile(mobilePath, `${definition.slug} mobile HTML`);
    const desktopHtml = await readFile(desktopPath, "utf8");
    const document = buildReaderDocument(definition, desktopHtml);
    const documentJson = `${JSON.stringify(document)}\n`;
    documents.set(definition.slug, documentJson);

    const imagePaths =
      definition.assetDirectory === null
        ? []
        : allFiles.filter((path) =>
            portableRelative(sourceRoot, path).startsWith(`${definition.assetDirectory}/`),
          );
    const pdfPaths = allFiles.filter((path) => {
      const relativePath = portableRelative(sourceRoot, path);
      return (
        relativePath.startsWith("pdf/") &&
        relativePath.slice(4).startsWith(definition.pdfPrefix) &&
        extname(path).toLowerCase() === ".pdf"
      );
    });
    const sourceFiles = [
      await fileRecord(sourceRoot, desktopPath, definition.slug, "desktop_html"),
      await fileRecord(sourceRoot, mobilePath, definition.slug, "mobile_html"),
      ...(await Promise.all(
        imagePaths.map((path) => fileRecord(sourceRoot, path, definition.slug, "image")),
      )),
      ...(await Promise.all(
        pdfPaths.map((path) => fileRecord(sourceRoot, path, definition.slug, "pdf")),
      )),
    ].sort((left, right) => left.relative_path.localeCompare(right.relative_path, "en"));
    issues.push({
      slug: definition.slug,
      source_url: definition.sourceUrl,
      document_object_key: `editorial/primary/${definition.slug}/reader.v1.json`,
      document_sha256: createHash("sha256").update(documentJson).digest("hex"),
      source_files: sourceFiles,
    });
  }

  const inventory = {
    issues: issues.length,
    html: issues.flatMap((issue) => issue.source_files).filter((file) => file.role.endsWith("_html")).length,
    images: issues.flatMap((issue) => issue.source_files).filter((file) => file.role === "image").length,
    pdfs: issues.flatMap((issue) => issue.source_files).filter((file) => file.role === "pdf").length,
  };
  return {
    manifest: {
      schema_version: "legacy-editorial-manifest.v1",
      owner_id: "primary",
      issues,
      inventory,
    },
    documents,
  };
}

async function writePackage(outputDirectory, editorialPackage) {
  const root = resolve(outputDirectory);
  await mkdir(join(root, "documents"), { recursive: true });
  await writeFile(
    join(root, "manifest.json"),
    `${JSON.stringify(editorialPackage.manifest, null, 2)}\n`,
    "utf8",
  );
  for (const [slug, document] of editorialPackage.documents) {
    await writeFile(join(root, "documents", `${slug}.json`), document, "utf8");
  }
  return root;
}

function argumentValue(arguments_, name) {
  const index = arguments_.indexOf(name);
  if (index === -1) return null;
  const value = arguments_[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }
  return value;
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const source = argumentValue(arguments_, "--source") ?? DEFAULT_SOURCE_ROOT;
  const output = argumentValue(arguments_, "--output");
  const editorialPackage = await buildLegacyEditorialPackage(source);
  if (output !== null) await writePackage(output, editorialPackage);
  console.log(JSON.stringify(editorialPackage.manifest.inventory));
  if (output !== null) console.log(`Private import package written to ${resolve(output)}.`);
  else console.log("Dry run only; pass --output to write a private import package.");
}

const invoked = process.argv[1] === undefined ? null : resolve(process.argv[1]);
if (invoked === fileURLToPath(import.meta.url)) await main();
