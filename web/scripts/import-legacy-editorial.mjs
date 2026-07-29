import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SOURCE_ROOT = "D:/Documents/随便/output";
const LEGACY_GENERATED_AT = "2026-07-29T00:00:00.000Z";
const MAX_UPLOAD_ATTEMPTS = 4;
const TRANSIENT_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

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
  const sourceFilesByObjectKey = new Map();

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
    for (const sourceFile of sourceFiles) {
      sourceFilesByObjectKey.set(
        sourceFile.object_key,
        resolve(sourceRoot, ...sourceFile.relative_path.split("/")),
      );
    }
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
  const editorialPackage = {
    manifest: {
      schema_version: "legacy-editorial-manifest.v1",
      owner_id: "primary",
      issues,
      inventory,
    },
    documents,
  };
  Object.defineProperty(editorialPackage, "sourceFilesByObjectKey", {
    value: sourceFilesByObjectKey,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return editorialPackage;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function assetKind(role) {
  if (role === "image") return "image";
  if (role === "pdf") return "pdf";
  return "attachment";
}

function stableAssetId(sourceFile) {
  const role = sourceFile.role.replaceAll("_", "-");
  return `legacy-${role}-${sha256(sourceFile.object_key).slice(0, 24)}`;
}

function issueImportRequest(editorialPackage, issue) {
  const serializedDocument = editorialPackage.documents.get(issue.slug);
  if (serializedDocument === undefined) {
    throw new Error(`Missing normalized reader document for ${issue.slug}.`);
  }
  if (sha256(serializedDocument) !== issue.document_sha256) {
    throw new Error(`Normalized reader checksum changed for ${issue.slug}.`);
  }
  const document = JSON.parse(serializedDocument);
  if (document.article_slug !== issue.slug) {
    throw new Error(`Normalized reader slug does not match ${issue.slug}.`);
  }
  return {
    document,
    assets: issue.source_files.map((sourceFile) => ({
      id: stableAssetId(sourceFile),
      article_slug: issue.slug,
      kind: assetKind(sourceFile.role),
      object_key: sourceFile.object_key,
      content_type: sourceFile.content_type,
      byte_size: sourceFile.byte_size,
      sha256: sourceFile.sha256,
      created_at: LEGACY_GENERATED_AT,
    })),
  };
}

export function buildLegacyEditorialImportRequests(editorialPackage) {
  return editorialPackage.manifest.issues.map((issue) =>
    issueImportRequest(editorialPackage, issue),
  );
}

function requireNonEmpty(value, label) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) throw new Error(`${label} is required.`);
  return normalized;
}

function normalizeEndpoint(rawEndpoint) {
  const endpoint = new URL(requireNonEmpty(rawEndpoint, "--endpoint"));
  const local = endpoint.hostname === "localhost" || endpoint.hostname === "127.0.0.1";
  if (
    (endpoint.protocol !== "https:" && !(local && endpoint.protocol === "http:")) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.pathname !== "/" && endpoint.pathname !== "")
  ) {
    throw new Error(
      "--endpoint must be an HTTPS origin (HTTP is allowed only for localhost).",
    );
  }
  return endpoint.origin;
}

function normalizeBucket(rawBucket) {
  const bucket = requireNonEmpty(rawBucket, "--bucket");
  if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/u.test(bucket)) {
    throw new Error("--bucket is not a valid GCS bucket name.");
  }
  return bucket;
}

function retryDelayMilliseconds(response, attempt) {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter !== null && retryAfter !== undefined) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(5_000, Math.max(100, Math.round(seconds * 1_000)));
    }
  }
  return Math.min(2_000, 200 * 2 ** (attempt - 1));
}

async function requestWithRetry(fetchImpl, url, init, label, options = {}) {
  const accepted = new Set(options.acceptedStatuses ?? []);
  const transientStatuses = options.transientStatuses ?? TRANSIENT_HTTP_STATUSES;
  const sleep = options.sleep ?? ((milliseconds) =>
    new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds)));
  let lastNetworkError = false;
  for (let attempt = 1; attempt <= MAX_UPLOAD_ATTEMPTS; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, init);
      lastNetworkError = false;
    } catch {
      lastNetworkError = true;
      if (attempt === MAX_UPLOAD_ATTEMPTS) break;
      await sleep(retryDelayMilliseconds(null, attempt));
      continue;
    }
    if (response.ok || accepted.has(response.status)) return response;
    if (!transientStatuses.has(response.status) || attempt === MAX_UPLOAD_ATTEMPTS) {
      throw new Error(`${label} failed with HTTP ${response.status}.`);
    }
    await response.arrayBuffer().catch(() => undefined);
    await sleep(retryDelayMilliseconds(response, attempt));
  }
  throw new Error(
    lastNetworkError
      ? `${label} failed after ${MAX_UPLOAD_ATTEMPTS} network attempts.`
      : `${label} failed after ${MAX_UPLOAD_ATTEMPTS} attempts.`,
  );
}

function bearerHeaders(accessToken, extra = {}) {
  return {
    Authorization: `Bearer ${accessToken}`,
    ...extra,
  };
}

async function verifiedSourceBody(editorialPackage, sourceFile) {
  const path = editorialPackage.sourceFilesByObjectKey?.get(sourceFile.object_key);
  if (path === undefined) {
    throw new Error(`Missing private source path for ${sourceFile.object_key}.`);
  }
  const body = await readFile(path);
  if (body.byteLength !== sourceFile.byte_size || sha256(body) !== sourceFile.sha256) {
    throw new Error(`Private source changed after packaging: ${sourceFile.relative_path}.`);
  }
  return body;
}

async function uploadAndVerifySourceFile(editorialPackage, sourceFile, options) {
  const body = await verifiedSourceBody(editorialPackage, sourceFile);
  const uploadUrl = new URL(
    `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(options.bucket)}/o`,
  );
  uploadUrl.searchParams.set("uploadType", "media");
  uploadUrl.searchParams.set("name", sourceFile.object_key);
  uploadUrl.searchParams.set("ifGenerationMatch", "0");
  const uploadResponse = await requestWithRetry(
    options.fetchImpl,
    uploadUrl,
    {
      method: "POST",
      headers: bearerHeaders(options.googleAccessToken, {
        "Content-Type": sourceFile.content_type,
        "Content-Length": String(body.byteLength),
      }),
      body,
    },
    `GCS upload for ${sourceFile.relative_path}`,
    {
      acceptedStatuses: [409, 412],
      sleep: options.sleep,
    },
  );
  await uploadResponse.arrayBuffer().catch(() => undefined);

  const verifyUrl = new URL(
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(options.bucket)}/o/${encodeURIComponent(sourceFile.object_key)}`,
  );
  verifyUrl.searchParams.set("alt", "media");
  const verifyResponse = await requestWithRetry(
    options.fetchImpl,
    verifyUrl,
    { headers: bearerHeaders(options.googleAccessToken) },
    `GCS integrity check for ${sourceFile.relative_path}`,
    { sleep: options.sleep },
  );
  const storedBody = Buffer.from(await verifyResponse.arrayBuffer());
  if (storedBody.byteLength !== sourceFile.byte_size || sha256(storedBody) !== sourceFile.sha256) {
    throw new Error(`GCS integrity check failed for ${sourceFile.relative_path}.`);
  }
}

function sessionCookie(response) {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  const rawCookie = setCookies[0] ?? response.headers.get("set-cookie");
  const cookie = rawCookie?.split(";", 1)[0]?.trim();
  if (!cookie || !cookie.includes("=")) {
    throw new Error("Site login did not return a session cookie.");
  }
  return cookie;
}

async function loginToSite(options) {
  const loginResponse = await requestWithRetry(
    options.fetchImpl,
    `${options.endpoint}/api/v1/auth/login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: options.endpoint,
      },
      body: JSON.stringify({ access_phrase: options.accessPhrase }),
    },
    "Site login",
    {
      transientStatuses: new Set([408, 425, 500, 502, 503, 504]),
      sleep: options.sleep,
    },
  );
  return sessionCookie(loginResponse);
}

async function importIssue(request, cookie, options) {
  const response = await requestWithRetry(
    options.fetchImpl,
    `${options.endpoint}/api/v1/editorial/imports`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        Origin: options.endpoint,
      },
      body: JSON.stringify(request),
    },
    `Site import for ${request.document.article_slug}`,
    { sleep: options.sleep },
  );
  const body = await response.json().catch(() => null);
  const expectedDocumentSha256 = sha256(JSON.stringify(request.document));
  const returnedAssets = new Map(
    Array.isArray(body?.assets) ? body.assets.map((asset) => [asset.id, asset]) : [],
  );
  const assetsMatch = request.assets.every((asset) => {
    const returned = returnedAssets.get(asset.id);
    return (
      returned?.object_key === asset.object_key &&
      returned?.byte_size === asset.byte_size &&
      returned?.sha256 === asset.sha256
    );
  });
  if (
    body?.schema_version !== "editorial-import.v1" ||
    body?.article?.slug !== request.document.article_slug ||
    body?.article?.status !== "ready" ||
    body?.document_sha256 !== expectedDocumentSha256 ||
    returnedAssets.size !== request.assets.length ||
    !assetsMatch
  ) {
    throw new Error(`Site import returned an invalid receipt for ${request.document.article_slug}.`);
  }
  return body;
}

export async function uploadLegacyEditorialPackage(editorialPackage, rawOptions) {
  const options = {
    endpoint: normalizeEndpoint(rawOptions.endpoint),
    bucket: normalizeBucket(rawOptions.bucket),
    googleAccessToken: requireNonEmpty(rawOptions.googleAccessToken, "GOOGLE_ACCESS_TOKEN"),
    accessPhrase: requireNonEmpty(rawOptions.accessPhrase, "IELTS_ACCESS_PHRASE"),
    fetchImpl: rawOptions.fetchImpl ?? globalThis.fetch,
    sleep: rawOptions.sleep,
  };
  if (typeof options.fetchImpl !== "function") throw new Error("Fetch is unavailable.");

  const sourceFiles = editorialPackage.manifest.issues.flatMap((issue) => issue.source_files);
  for (const sourceFile of sourceFiles) {
    await uploadAndVerifySourceFile(editorialPackage, sourceFile, options);
  }
  const cookie = await loginToSite(options);
  const requests = buildLegacyEditorialImportRequests(editorialPackage);
  const receipts = [];
  for (const request of requests) receipts.push(await importIssue(request, cookie, options));
  return {
    uploaded_files: sourceFiles.length,
    imported_issues: receipts.length,
    receipts,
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

function validateArguments(arguments_) {
  const valueArguments = new Set(["--source", "--output", "--endpoint", "--bucket"]);
  const booleanArguments = new Set(["--upload"]);
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (booleanArguments.has(argument)) continue;
    if (!valueArguments.has(argument)) throw new Error(`Unknown argument: ${argument}.`);
    const value = arguments_[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`${argument} requires a value.`);
    }
    index += 1;
  }
}

function environmentSecret(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set for --upload.`);
  return value;
}

async function main() {
  const arguments_ = process.argv.slice(2);
  validateArguments(arguments_);
  const source = argumentValue(arguments_, "--source") ?? DEFAULT_SOURCE_ROOT;
  const output = argumentValue(arguments_, "--output");
  const shouldUpload = arguments_.includes("--upload");
  const endpoint = argumentValue(arguments_, "--endpoint");
  const bucket = argumentValue(arguments_, "--bucket");
  if (!shouldUpload && (endpoint !== null || bucket !== null)) {
    throw new Error("--endpoint and --bucket require --upload.");
  }
  if (shouldUpload && (endpoint === null || bucket === null)) {
    throw new Error("--upload requires --endpoint and --bucket.");
  }
  const editorialPackage = await buildLegacyEditorialPackage(source);
  if (output !== null) await writePackage(output, editorialPackage);
  console.log(JSON.stringify(editorialPackage.manifest.inventory));
  if (output !== null) console.log(`Private import package written to ${resolve(output)}.`);
  if (shouldUpload) {
    const result = await uploadLegacyEditorialPackage(editorialPackage, {
      endpoint,
      bucket,
      googleAccessToken: environmentSecret("GOOGLE_ACCESS_TOKEN"),
      accessPhrase: environmentSecret("IELTS_ACCESS_PHRASE"),
    });
    console.log(
      `Verified ${result.uploaded_files} private source files and imported ${result.imported_issues} issues.`,
    );
  } else if (output === null) {
    console.log("Dry run only; pass --output to write a private import package.");
  } else {
    console.log("Package only; pass --upload with --endpoint and --bucket to import it.");
  }
}

const invoked = process.argv[1] === undefined ? null : resolve(process.argv[1]);
if (invoked === fileURLToPath(import.meta.url)) await main();
