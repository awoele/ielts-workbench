import { lstat, readFile, readdir } from "node:fs/promises";
import { basename, extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
export const MAX_ARTIFACT_BYTES = 5 * 1024 * 1024;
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
const forbiddenContentPaths = [
  ["private-materials", /private-materials/iu],
  ["data/generated", /data[\\/]+generated/iu],
  ["data/history", /data[\\/]+history/iu],
  [".local", /\.local[\\/]+/iu],
  ["access-phrase.txt", /access-phrase\.txt/iu],
];
const forbiddenArtifactPaths = [
  ["private-materials", /(?:^|\/)private-materials(?:\/|$)/iu],
  ["data/generated", /(?:^|\/)data\/generated(?:\/|$)/iu],
  ["data/history", /(?:^|\/)data\/history(?:\/|$)/iu],
  [".local", /(?:^|\/)\.local(?:\/|$)/iu],
  ["access-phrase.txt", /(?:^|\/)access-phrase\.txt$/iu],
];
const localVariableFilePattern = /^(?:\.dev\.vars|\.env)(?:[._-].*)?$/iu;
const windowsDrivePathPattern = /\b[A-Za-z]:[\\/][^"'`\r\n<>]*/u;
const urlCandidatePattern = /(?:https?:)?\/\/[^\s"'`\\<>;,]+/giu;
const authVerifierName = "AUTH_ACCESS_VERIFIER";
const geminiApiKeyAssignmentPattern =
  /(?:^|[\s,;{}])["']?GEMINI_API_KEY["']?\s*(?:=|:)/gmu;
const googleCredentialAssignmentPattern =
  /(?:^|[\s,;{}])["']?GOOGLE_SERVICE_ACCOUNT_JSON_B64["']?\s*(?:=|:)/gmu;
const gcsGatewaySecretAssignmentPattern =
  /(?:^|[\s,;{}])["']?GCS_GATEWAY_SECRET["']?\s*(?:=|:)/gmu;
const googlePrivateKeyPattern =
  /-----BEGIN PRIVATE KEY-----(?:\\r?\\n|\r?\n)(?:[A-Za-z0-9+/=]{16,}(?:\\r?\\n|\r?\n))+-----END PRIVATE KEY-----/gu;
const serviceAccountPrivateKeyFieldPattern =
  /["']private_key["']\s*:\s*["'][^"']{24,}/giu;
const googleOAuthTokenPatterns = [
  /\bya29\.[A-Za-z0-9._-]{20,}\b/gu,
  /\b1\/\/[A-Za-z0-9._-]{20,}\b/gu,
];
const geminiStyleSecretPatterns = [
  /\bAQ\.[A-Za-z0-9_-]{32,}\b/gu,
  /\bAIza[A-Za-z0-9_-]{30,}\b/gu,
];
const literalAuthorizationCredentialPattern =
  /\b(?:Authorization|Proxy-Authorization|x-goog-api-key)\b\s*[:=]\s*["']?(?:Bearer\s+)?[A-Za-z0-9._~+/=-]{32,}["']?/giu;
const literalGatewayCredentialPattern =
  /\bX-Ielts-Gcs-Gateway-Key\b\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{32,}["']?/giu;

function isClientArtifact(artifactPath) {
  return artifactPath === "client" || artifactPath.startsWith("client/");
}

async function artifactEntriesBelow(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory()
        ? [path, ...(await artifactEntriesBelow(path))]
        : [path];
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

function normalizedArtifactPath(root, path) {
  return relative(root, path).replaceAll("\\", "/");
}

function binaryMagic(buffer) {
  if (buffer.subarray(0, 5).equals(Buffer.from("%PDF-", "ascii"))) {
    return "PDF";
  }
  if (buffer.subarray(0, 3).equals(Buffer.from("ID3", "ascii"))) {
    return "MP3";
  }
  if (
    buffer.length >= 2 &&
    buffer[0] === 0xff &&
    (buffer[1] & 0xe0) === 0xe0
  ) {
    return "MP3";
  }
  return null;
}

function isApprovedWebFont(buffer, artifactPath) {
  const extension = extname(artifactPath).toLowerCase();
  const isPublicFontPath =
    artifactPath.startsWith("client/fonts/") ||
    artifactPath.startsWith("client/assets/");
  if (
    (extension !== ".woff" && extension !== ".woff2") ||
    !isPublicFontPath
  ) {
    return false;
  }
  const expectedMagic = extension === ".woff2" ? "wOF2" : "wOFF";
  return buffer.subarray(0, 4).equals(Buffer.from(expectedMagic, "ascii"));
}

function isApprovedClientWebp(buffer, artifactPath) {
  return (
    artifactPath.startsWith("client/assets/") &&
    extname(artifactPath).toLowerCase() === ".webp" &&
    buffer.length >= 12 &&
    buffer.subarray(0, 4).equals(Buffer.from("RIFF", "ascii")) &&
    buffer.subarray(8, 12).equals(Buffer.from("WEBP", "ascii"))
  );
}

function isApprovedAuthVerifierReference(text, index, artifactPath) {
  const normalized = artifactPath.toLowerCase();
  if (!normalized.startsWith("ielts_workbench/")) {
    return false;
  }

  const before = text.slice(Math.max(0, index - 96), index);
  const after = text.slice(index + authVerifierName.length, index + 128);
  if (/^\s*=/u.test(after)) {
    return false;
  }

  if (basename(normalized) === "wrangler.json") {
    return /"required"\s*:\s*\[[^\]]*"$/u.test(before) && /^"/u.test(after);
  }

  return (
    /\b[A-Za-z_$][\w$]*\.env\.$/u.test(before) ||
    (/\b[A-Za-z_$][\w$]*\.env\[\s*["']$/u.test(before) &&
      /^["']\s*\]/u.test(after))
  );
}

function authVerifierFailures(text, artifactPath) {
  const failures = [];
  let index = text.indexOf(authVerifierName);
  while (index !== -1) {
    if (!isApprovedAuthVerifierReference(text, index, artifactPath)) {
      failures.push(
        `${artifactPath}: ${authVerifierName} outside approved Worker binding reference`,
      );
    }
    index = text.indexOf(authVerifierName, index + authVerifierName.length);
  }
  return failures;
}

function aiCredentialFailures(text, artifactPath) {
  const failures = [];
  if (geminiApiKeyAssignmentPattern.test(text)) {
    failures.push(`${artifactPath}: GEMINI_API_KEY assignment in public build`);
  }
  geminiApiKeyAssignmentPattern.lastIndex = 0;

  if (googleCredentialAssignmentPattern.test(text)) {
    failures.push(
      `${artifactPath}: GOOGLE_SERVICE_ACCOUNT_JSON_B64 assignment in public build`,
    );
  }
  googleCredentialAssignmentPattern.lastIndex = 0;

  if (gcsGatewaySecretAssignmentPattern.test(text)) {
    failures.push(`${artifactPath}: GCS_GATEWAY_SECRET assignment in public build`);
  }
  gcsGatewaySecretAssignmentPattern.lastIndex = 0;

  if (
    googlePrivateKeyPattern.test(text) ||
    serviceAccountPrivateKeyFieldPattern.test(text)
  ) {
    failures.push(`${artifactPath}: Google service-account private key in public build`);
  }
  googlePrivateKeyPattern.lastIndex = 0;
  serviceAccountPrivateKeyFieldPattern.lastIndex = 0;

  if (googleOAuthTokenPatterns.some((pattern) => pattern.test(text))) {
    failures.push(`${artifactPath}: Google OAuth token in public build`);
  }
  for (const pattern of googleOAuthTokenPatterns) pattern.lastIndex = 0;

  if (geminiStyleSecretPatterns.some((pattern) => pattern.test(text))) {
    failures.push(`${artifactPath}: Gemini-style secret value in public build`);
  }
  for (const pattern of geminiStyleSecretPatterns) {
    pattern.lastIndex = 0;
  }

  if (literalAuthorizationCredentialPattern.test(text)) {
    failures.push(
      `${artifactPath}: literal authorization credential value in public build`,
    );
  }
  literalAuthorizationCredentialPattern.lastIndex = 0;
  if (literalGatewayCredentialPattern.test(text)) {
    failures.push(
      `${artifactPath}: literal GCS gateway credential value in public build`,
    );
  }
  literalGatewayCredentialPattern.lastIndex = 0;
  return failures;
}

function trimUrlCandidate(candidate) {
  return candidate.replace(/[\])}]+$/u, "");
}

function isApprovedPolicyOrigin(text, index, candidate) {
  if (candidate !== "https://ielts.org") {
    return false;
  }
  const before = text.slice(Math.max(0, index - 48), index);
  return /(?:frame-src|media-src)(?:\s+'self')?\s*$/u.test(before);
}

function ieltsUrlFailures(text, artifactPath, approvedUrls) {
  const failures = [];
  const normalizedText = text
    .replace(/\\(?:\/|u002f|x2f)/giu, "/")
    .replace(/\\(?:u003a|x3a)/giu, ":");
  for (const match of normalizedText.matchAll(urlCandidatePattern)) {
    const candidate = trimUrlCandidate(match[0]);
    if (!candidate.toLowerCase().includes("ielts.org")) {
      continue;
    }
    if (
      approvedUrls.has(candidate) ||
      isApprovedPolicyOrigin(normalizedText, match.index, candidate)
    ) {
      continue;
    }
    failures.push(`${artifactPath}: unreviewed IELTS URL ${candidate}`);
  }
  return failures;
}

export async function auditPublicArtifacts({ artifactRoot = distRoot } = {}) {
  const failures = [];
  const [entries, catalogText, allowlistText, sourceCatalogText] = await Promise.all([
    artifactEntriesBelow(artifactRoot),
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
    failures.push(
      "catalog inventory does not equal 33 items (29 official + 4 synthetic)",
    );
  }

  const approvedIds = Object.keys(allowlist.exercises).sort();
  const approvedResourceIds = Object.keys(allowlist.exercise_resources).sort();
  const officialIds = officialItems.map((item) => item.exercise_id).sort();
  if (
    JSON.stringify(officialIds) !== JSON.stringify(approvedIds) ||
    JSON.stringify(approvedResourceIds) !== JSON.stringify(approvedIds)
  ) {
    failures.push(
      "official exercise IDs do not exactly match the reviewed allowlist",
    );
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
    if (
      JSON.stringify(actualMetadata) !== JSON.stringify(metadata.slice(0, 9))
    ) {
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
        failures.push(
          `${item.exercise_id}: unreviewed resource ${resource.asset_id}`,
        );
      }
    }
  }

  failures.push(
    ...forbiddenJsonKeys(catalog).map(
      (location) => `${catalogPath}: forbidden key ${location}`,
    ),
  );
  const approvedUrls = new Set([
    ...Object.values(allowlist.resources).map((entry) => entry[0]),
    ...(allowlist.public_urls ?? []),
  ]);

  let fileCount = 0;
  for (const path of entries) {
    const artifactPath = normalizedArtifactPath(artifactRoot, path);
    for (const [label, pattern] of forbiddenArtifactPaths) {
      if (pattern.test(artifactPath)) {
        failures.push(`${artifactPath}: forbidden artifact path ${label}`);
      }
    }
    if (localVariableFilePattern.test(basename(path))) {
      failures.push(`${artifactPath}: local variable file in public build`);
    }

    const fileStat = await lstat(path);
    if (fileStat.isDirectory()) {
      continue;
    }
    if (fileStat.isSymbolicLink()) {
      failures.push(`${artifactPath}: symbolic link in public build`);
      continue;
    }
    if (!fileStat.isFile()) {
      failures.push(`${artifactPath}: non-regular artifact in public build`);
      continue;
    }
    fileCount += 1;
    if (fileStat.size > MAX_ARTIFACT_BYTES) {
      failures.push(`${artifactPath}: exceeds 5 MiB artifact limit`);
      continue;
    }

    const buffer = await readFile(path);
    const magic = binaryMagic(buffer);
    if (magic !== null) {
      failures.push(`${artifactPath}: forbidden ${magic} magic in public build`);
    }
    if (isApprovedWebFont(buffer, artifactPath)) {
      continue;
    }
    if (isApprovedClientWebp(buffer, artifactPath)) {
      continue;
    }
    const text = buffer.toString("utf8");

    if (
      /\bOPENAI_API_KEY\b/u.test(text) &&
      !artifactPath.startsWith("ielts_workbench/")
    ) {
      failures.push(`${artifactPath}: OPENAI_API_KEY in public build`);
    }
    if (/\bsk-[A-Za-z0-9_-]{20,}\b/u.test(text)) {
      failures.push(`${artifactPath}: OpenAI-style secret value in public build`);
    }
    failures.push(...aiCredentialFailures(text, artifactPath));
    failures.push(...authVerifierFailures(text, artifactPath));
    for (const secretValue of localSecretValues) {
      if (text.includes(secretValue)) {
        failures.push(`${artifactPath}: local secret value in public build`);
      }
    }
    failures.push(...ieltsUrlFailures(text, artifactPath, approvedUrls));

    for (const [label, pattern] of forbiddenContentPaths) {
      if (pattern.test(text)) {
        failures.push(`${artifactPath}: forbidden content path ${label}`);
      }
    }
    if (windowsDrivePathPattern.test(text)) {
      failures.push(`${artifactPath}: Windows drive path in public build`);
    }

    if (extname(path).toLowerCase() === ".json") {
      try {
        const locations = forbiddenJsonKeys(JSON.parse(text));
        failures.push(
          ...locations.map((location) => `${artifactPath}: ${location}`),
        );
      } catch {
        failures.push(`${artifactPath}: invalid JSON artifact`);
      }
    } else {
      if (isClientArtifact(artifactPath)) {
        for (const key of forbiddenKeys) {
          const propertyPattern = new RegExp(
            `(?:["']${key}["']|\\b${key})\\s*:`,
            "i",
          );
          if (propertyPattern.test(text)) {
            failures.push(`${artifactPath}: forbidden key ${key}`);
          }
        }
      }
    }
  }

  return { failures, fileCount };
}

function artifactRootFromArguments(arguments_) {
  const optionIndex = arguments_.indexOf("--dist-root");
  if (optionIndex === -1) {
    return distRoot;
  }
  const value = arguments_[optionIndex + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error("--dist-root requires a directory path");
  }
  return resolve(process.cwd(), value);
}

async function main() {
  const artifactRoot = artifactRootFromArguments(process.argv.slice(2));
  const { failures, fileCount } = await auditPublicArtifacts({ artifactRoot });
  if (failures.length > 0) {
    console.error("Public artifact audit failed:\n" + failures.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Public artifact audit passed (${fileCount} files scanned).`);
  }
}

const invokedPath = process.argv[1] === undefined ? null : resolve(process.argv[1]);
if (invokedPath === fileURLToPath(import.meta.url)) {
  await main();
}
