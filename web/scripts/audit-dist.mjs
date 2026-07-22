import { readFile, readdir, stat } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const distRoot = resolve(import.meta.dirname, "../dist");
const catalogPath = resolve(webRoot, "content/catalog.v1.json");
const allowlistPath = resolve(
  webRoot,
  "content/official-public-allowlist.v1.json",
);
const sourceCatalogPath = resolve(
  webRoot,
  "../data/source-catalogs/ielts-org-academic-samples-2023.v1.json",
);
const localDevVarsPath = resolve(webRoot, ".dev.vars");
const localPhrasePath = resolve(webRoot, ".local/access-phrase.txt");
const forbiddenKeys = [
  "exact_key",
  "accepted",
  "answer_refs",
  "relative_path",
  "filesystem_path",
  "local_path",
  "transcript",
  "learner_notes",
];
const forbiddenPaths = [
  /data[\\/]generated/i,
  /private-materials/i,
  /\.local[\\/]/i,
  /access-phrase\.txt/i,
  /\b[A-Za-z]:[\\/][^"'`\s]*/,
];
const textExtensions = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".map",
  ".mjs",
  ".txt",
]);
const extensionlessTextFiles = new Set(["_headers", ".assetsignore"]);

async function filesBelow(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? filesBelow(path) : [path];
    }),
  );
  return nested.flat();
}

function forbiddenJsonKeys(value, location = "$") {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      forbiddenJsonKeys(entry, `${location}[${index}]`),
    );
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, entry]) => [
    ...(forbiddenKeys.includes(key) ? [`${location}.${key}`] : []),
    ...forbiddenJsonKeys(entry, `${location}.${key}`),
  ]);
}

function expectedResponseFields(metadata) {
  const questionCount = metadata[7];
  const policy = metadata[9];
  if (policy === "numbered_short_text") {
    return Array.from({ length: questionCount }, (_, index) => ({
      field_id: `response_${index + 1}`,
      label: `Answer ${index + 1}`,
      kind: "short_text",
      required: false,
      options: [],
    }));
  }
  if (policy === "essay") {
    return [
      {
        field_id: "essay",
        label: "Response",
        kind: "long_text",
        required: true,
        options: [],
      },
    ];
  }
  return [
    {
      field_id: "notes",
      label: "Preparation notes",
      kind: "long_text",
      required: false,
      options: [],
    },
    {
      field_id: "transcript",
      label: "Transcript or speaking notes",
      kind: "long_text",
      required: true,
      options: [],
    },
  ];
}

async function readOptional(path) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

function secretValuesFromDevVars(text) {
  if (text === null) {
    return [];
  }
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 && !line.startsWith("#") && line.includes("="),
    )
    .map((line) => line.slice(line.indexOf("=") + 1).trim())
    .map((value) => value.replace(/^(['"`])([\s\S]*)\1$/u, "$2"))
    .filter((value) => value.length >= 16);
}

const failures = [];
const [files, catalogText, allowlistText, sourceCatalogText] = await Promise.all([
  filesBelow(distRoot),
  readFile(catalogPath, "utf8"),
  readFile(allowlistPath, "utf8"),
  readFile(sourceCatalogPath, "utf8"),
]);
const [localDevVars, localPhrase] = await Promise.all([
  readOptional(localDevVarsPath),
  readOptional(localPhrasePath),
]);
const localSecretValues = [
  ...secretValuesFromDevVars(localDevVars),
  ...(localPhrase?.trim().length >= 16 ? [localPhrase.trim()] : []),
];
const catalog = JSON.parse(catalogText);
const allowlist = JSON.parse(allowlistText);
const sourceCatalog = JSON.parse(sourceCatalogText);

const sourceAssetById = new Map(
  sourceCatalog.assets.map((asset) => [asset.asset_id, asset]),
);
for (const [assetId, expected] of Object.entries(allowlist.resources)) {
  const source = sourceAssetById.get(assetId);
  if (
    source === undefined ||
    JSON.stringify([source.url, source.media_type, source.role]) !==
      JSON.stringify(expected)
  ) {
    failures.push(`allowlist resource ${assetId}: source-catalog mismatch`);
  }
}

const officialItems = catalog.items.filter(
  (item) => item.source_class === "official_sample",
);
const syntheticItems = catalog.items.filter(
  (item) => item.source_class === "synthetic",
);
if (
  catalog.schema_version !== "catalog.v1" ||
  catalog.items.length !== 33 ||
  officialItems.length !== 29 ||
  syntheticItems.length !== 4
) {
  failures.push("catalog inventory does not equal 33 items (29 official + 4 synthetic)");
}

const approvedIds = Object.keys(allowlist.exercises).sort();
const approvedResourceIds = Object.keys(allowlist.exercise_resources).sort();
const officialIds = officialItems.map((item) => item.exercise_id).sort();
if (
  JSON.stringify(officialIds) !== JSON.stringify(approvedIds) ||
  JSON.stringify(approvedResourceIds) !== JSON.stringify(approvedIds)
) {
  failures.push("official exercise IDs do not exactly match the reviewed allowlist");
}

for (const item of officialItems) {
  const metadata = allowlist.exercises[item.exercise_id];
  if (metadata === undefined) {
    failures.push(`${item.exercise_id}: missing reviewed metadata`);
    continue;
  }
  const actualMetadata = [
    item.title,
    item.exam_variant,
    item.skill,
    item.part,
    item.task_type,
    item.difficulty,
    item.duration_seconds,
    item.question_count,
    item.marking_mode,
  ];
  if (JSON.stringify(actualMetadata) !== JSON.stringify(metadata.slice(0, 9))) {
    failures.push(`${item.exercise_id}: public metadata mismatch`);
  }
  if (
    JSON.stringify(item.response_schema?.fields) !==
    JSON.stringify(expectedResponseFields(metadata))
  ) {
    failures.push(`${item.exercise_id}: response fields are not generic`);
  }
  if (!Array.isArray(item.content_blocks) || item.content_blocks.length !== 0) {
    failures.push(`${item.exercise_id}: official prompt content is public`);
  }
  const actualLocators = (item.resources ?? []).map((resource) =>
    resource.page_start === undefined || resource.page_end === undefined
      ? [resource.asset_id]
      : [resource.asset_id, resource.page_start, resource.page_end],
  );
  if (
    JSON.stringify(actualLocators) !==
    JSON.stringify(allowlist.exercise_resources[item.exercise_id])
  ) {
    failures.push(`${item.exercise_id}: resource/page locator mismatch`);
  }
  const pagedQuestionDocuments = (item.resources ?? []).filter(
    (resource) =>
      resource.role === "question_document" &&
      resource.page_start !== undefined &&
      resource.page_end !== undefined,
  );
  if (pagedQuestionDocuments.length !== 1) {
    failures.push(`${item.exercise_id}: expected one paged question document`);
  }
  for (const resource of item.resources ?? []) {
    const expected = allowlist.resources[resource.asset_id];
    if (
      expected === undefined ||
      JSON.stringify([resource.url, resource.media_type, resource.role]) !==
        JSON.stringify(expected)
    ) {
      failures.push(`${item.exercise_id}: unreviewed resource ${resource.asset_id}`);
    }
  }
}

failures.push(
  ...forbiddenJsonKeys(catalog).map(
    (location) => `${catalogPath}: forbidden key ${location}`,
  ),
);
const approvedUrls = new Set(
  Object.values(allowlist.resources).map((entry) => entry[0]),
);
const approvedIeltsPolicyOrigins = new Set(["https://ielts.org"]);

for (const path of files) {
  const fileStat = await stat(path);
  if (/^\.dev\.vars(?:\.|$)|^\.env(?:\.|$)/u.test(basename(path))) {
    failures.push(`${path}: local variable file in public build`);
  }
  if (
    !fileStat.isFile() ||
    (!textExtensions.has(extname(path).toLowerCase()) &&
      !extensionlessTextFiles.has(basename(path)))
  ) {
    continue;
  }

  const text = await readFile(path, "utf8");
  if (/AUTH_ACCESS_VERIFIER\s*=/u.test(text)) {
    failures.push(`${path}: access verifier assignment in public build`);
  }
  for (const secretValue of localSecretValues) {
    if (text.includes(secretValue)) {
      failures.push(`${path}: local secret value in public build`);
    }
  }
  for (const match of text.matchAll(/https:\/\/[^"'`\s\\<>;,]+/g)) {
    const candidate = match[0];
    if (
      candidate.includes("ielts.org") &&
      !approvedUrls.has(candidate) &&
      !approvedIeltsPolicyOrigins.has(candidate)
    ) {
      failures.push(`${path}: unreviewed IELTS URL ${candidate}`);
    }
  }
  for (const pattern of forbiddenPaths) {
    if (pattern.test(text)) {
      failures.push(`${path}: forbidden path ${pattern}`);
    }
  }

  if (extname(path).toLowerCase() === ".json") {
    try {
      const locations = forbiddenJsonKeys(JSON.parse(text));
      failures.push(...locations.map((location) => `${path}: ${location}`));
    } catch {
      failures.push(`${path}: invalid JSON artifact`);
    }
  } else {
    for (const key of forbiddenKeys) {
      const propertyPattern = new RegExp(
        `(?:["']${key}["']|\\b${key})\\s*:`,
        "i",
      );
      if (propertyPattern.test(text)) {
        failures.push(`${path}: forbidden key ${key}`);
      }
    }
  }
}

if (failures.length > 0) {
  console.error("Public artifact audit failed:\n" + failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Public artifact audit passed (${files.length} files scanned).`);
}
