import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, "../..");
const webRoot = resolve(scriptDirectory, "..");

const paths = {
  syntheticBank: resolve(
    repositoryRoot,
    "data/fixtures/synthetic-four-skill-v1/bank.v1.json",
  ),
  officialBank: resolve(
    repositoryRoot,
    "data/generated/ielts-org-academic-samples-2023-v1/bank.v1.json",
  ),
  sourceCatalog: resolve(
    repositoryRoot,
    "data/source-catalogs/ielts-org-academic-samples-2023.v1.json",
  ),
  publicAllowlist: resolve(
    webRoot,
    "content/official-public-allowlist.v1.json",
  ),
  output: resolve(webRoot, "content/catalog.v1.json"),
};

function invariant(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sourceCatalogFingerprint(sourceCatalog) {
  const payload = {
    catalog_id: sourceCatalog.catalog_id,
    version: sourceCatalog.version,
    assets: sourceCatalog.assets.map((asset) => ({
      asset_id: asset.asset_id,
      url: asset.url,
      bytes: asset.bytes,
      sha256: asset.sha256,
      media_type: asset.media_type,
      role: asset.role,
      relative_path: asset.relative_path,
    })),
  };
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

function copyResponseSchema(responseSchema, exerciseId) {
  invariant(
    responseSchema && Array.isArray(responseSchema.fields),
    `${exerciseId}: missing response fields.`,
  );

  return {
    fields: responseSchema.fields.map((field) => ({
      field_id: field.field_id,
      label: field.label,
      kind: field.kind,
      required: field.required,
      options: [...field.options],
    })),
  };
}

function copySyntheticContentBlock(block, exerciseId) {
  switch (block.kind) {
    case "instructions":
    case "prompt":
    case "cue_card":
      return { kind: block.kind, text: block.text };
    case "passage":
      return { kind: block.kind, title: block.title, text: block.text };
    case "questions":
      return { kind: block.kind, items: [...block.items] };
    default:
      throw new Error(`${exerciseId}: unsupported public content block.`);
  }
}

function copyCore(exercise) {
  return {
    exercise_id: exercise.exercise_id,
    title: exercise.title,
    exam_variant: exercise.exam_variant,
    skill: exercise.skill,
    part: exercise.part,
    task_type: exercise.task_type,
    difficulty: exercise.difficulty,
    duration_seconds: exercise.duration_seconds,
    question_count: exercise.question_count,
  };
}

function buildSyntheticItem(exercise) {
  invariant(exercise.private_only === false, `${exercise.exercise_id}: private fixture.`);
  invariant(
    exercise.copyright_status === "synthetic",
    `${exercise.exercise_id}: fixture is not labelled synthetic.`,
  );

  return {
    ...copyCore(exercise),
    source_class: "synthetic",
    marking_mode: exercise.marking.mode,
    response_schema: copyResponseSchema(
      exercise.response_schema,
      exercise.exercise_id,
    ),
    content_blocks: exercise.content_blocks.map((block) =>
      copySyntheticContentBlock(block, exercise.exercise_id),
    ),
    resources: [],
  };
}

function isCanonicalOfficialUrl(value) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "ielts.org" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      url.pathname.startsWith("/cdn/") &&
      decodeURIComponent(url.pathname) === url.pathname
    );
  } catch {
    return false;
  }
}

function buildOfficialResource(
  reference,
  assetById,
  approvedResources,
  exerciseId,
) {
  const asset = assetById.get(reference.asset_id);
  const approved = approvedResources[reference.asset_id];
  invariant(asset, `${exerciseId}: unknown source asset ${reference.asset_id}.`);
  invariant(
    Array.isArray(approved) && approved.length === 3,
    `${exerciseId}: source asset is not in the reviewed public allowlist.`,
  );
  invariant(
    typeof asset.sha256 === "string" && /^[a-f0-9]{64}$/.test(asset.sha256),
    `${exerciseId}: source asset ${reference.asset_id} has no verified hash.`,
  );
  invariant(
    reference.relative_path === asset.relative_path,
    `${exerciseId}: source asset path does not match the catalog.`,
  );
  invariant(
    reference.media_type === asset.media_type,
    `${exerciseId}: source media type does not match the catalog.`,
  );
  invariant(
    reference.role === asset.role,
    `${exerciseId}: source role does not match the catalog.`,
  );
  invariant(
    isCanonicalOfficialUrl(asset.url),
    `${exerciseId}: source URL is not a canonical IELTS.org CDN URL.`,
  );
  invariant(
    asset.url === approved[0] &&
      asset.media_type === approved[1] &&
      asset.role === approved[2],
    `${exerciseId}: source asset does not exactly match the reviewed allowlist.`,
  );

  const resource = {
    asset_id: asset.asset_id,
    url: asset.url,
    media_type: asset.media_type,
    role: reference.role ?? asset.role,
    presentation_mode:
      asset.role === "question_document"
        ? "official_new_tab"
        : "inline_if_allowed",
  };

  if (reference.page_start !== undefined || reference.page_end !== undefined) {
    invariant(
      Number.isInteger(reference.page_start) &&
        Number.isInteger(reference.page_end) &&
        reference.page_start > 0 &&
        reference.page_end >= reference.page_start,
      `${exerciseId}: invalid official page bounds.`,
    );
    resource.page_start = reference.page_start;
    resource.page_end = reference.page_end;
  }

  return resource;
}

function officialMetadata(exerciseId, entry) {
  invariant(
    Array.isArray(entry) && entry.length === 10,
    `${exerciseId}: missing reviewed public metadata.`,
  );
  return {
    exercise_id: exerciseId,
    title: entry[0],
    exam_variant: entry[1],
    skill: entry[2],
    part: entry[3],
    task_type: entry[4],
    difficulty: entry[5],
    duration_seconds: entry[6],
    question_count: entry[7],
    marking_mode: entry[8],
    response_policy: entry[9],
  };
}

function genericOfficialResponseSchema(metadata) {
  if (metadata.response_policy === "numbered_short_text") {
    return {
      fields: Array.from({ length: metadata.question_count }, (_, index) => ({
        field_id: `response_${index + 1}`,
        label: `Answer ${index + 1}`,
        kind: "short_text",
        required: false,
        options: [],
      })),
    };
  }
  if (metadata.response_policy === "essay") {
    return {
      fields: [
        {
          field_id: "essay",
          label: "Response",
          kind: "long_text",
          required: true,
          options: [],
        },
      ],
    };
  }
  invariant(
    metadata.response_policy === "speaking_notes",
    `${metadata.exercise_id}: unsupported response policy.`,
  );
  return {
    fields: [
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
    ],
  };
}

function buildOfficialItem(
  exercise,
  assetById,
  approvedExercises,
  approvedResources,
  approvedExerciseResources,
) {
  const metadata = officialMetadata(
    exercise.exercise_id,
    approvedExercises[exercise.exercise_id],
  );
  invariant(exercise.private_only === true, `${exercise.exercise_id}: bank is not private.`);
  invariant(
    Array.isArray(exercise.content_blocks),
    `${exercise.exercise_id}: official content block shape is invalid.`,
  );
  invariant(
    Array.isArray(exercise.marking?.answer_refs) &&
      exercise.marking.answer_refs.length === 0,
    `${exercise.exercise_id}: official answer references must be empty.`,
  );
  invariant(
    exercise.marking.exact_key === undefined ||
      Object.keys(exercise.marking.exact_key).length === 0,
    `${exercise.exercise_id}: official answer keys must be empty.`,
  );
  invariant(
    exercise.marking.mode === "self_review" ||
      exercise.marking.mode === "coach_review",
    `${exercise.exercise_id}: official samples cannot be objectively marked.`,
  );

  for (const field of [
    "title",
    "exam_variant",
    "skill",
    "part",
    "task_type",
    "difficulty",
    "duration_seconds",
    "question_count",
  ]) {
    invariant(
      exercise[field] === metadata[field],
      `${exercise.exercise_id}: ${field} does not match reviewed public metadata.`,
    );
  }
  invariant(
    exercise.marking.mode === metadata.marking_mode,
    `${exercise.exercise_id}: marking mode does not match reviewed public metadata.`,
  );

  const responseSchema = genericOfficialResponseSchema(metadata);
  invariant(
    canonicalJson(exercise.response_schema) === canonicalJson(responseSchema),
    `${exercise.exercise_id}: response schema is not the reviewed generic shape.`,
  );

  const sourceLocators = exercise.content_blocks.filter(
    (block) => block.kind === "source_locator",
  );
  const questionDocuments = exercise.source_refs.filter(
    (reference) => reference.role === "question_document",
  );
  invariant(
    sourceLocators.length === 1 && questionDocuments.length === 1,
    `${exercise.exercise_id}: expected one question-document page locator.`,
  );
  invariant(
    Number.isInteger(sourceLocators[0].page_start) &&
      Number.isInteger(sourceLocators[0].page_end) &&
      Number.isInteger(questionDocuments[0].page_start) &&
      Number.isInteger(questionDocuments[0].page_end),
    `${exercise.exercise_id}: question-document page locator is required.`,
  );
  invariant(
    sourceLocators[0].page_start === questionDocuments[0].page_start &&
      sourceLocators[0].page_end === questionDocuments[0].page_end,
    `${exercise.exercise_id}: source locator does not match the question document.`,
  );

  const references = [...exercise.source_refs, ...exercise.media];
  const approvedLocators = approvedExerciseResources[exercise.exercise_id];
  const actualLocators = references.map((reference) =>
    reference.page_start === undefined || reference.page_end === undefined
      ? [reference.asset_id]
      : [reference.asset_id, reference.page_start, reference.page_end],
  );
  invariant(
    Array.isArray(approvedLocators) &&
      canonicalJson(actualLocators) === canonicalJson(approvedLocators),
    `${exercise.exercise_id}: resources or page locators do not match review.`,
  );
  const resources = references.map((reference) =>
    buildOfficialResource(
      reference,
      assetById,
      approvedResources,
      exercise.exercise_id,
    ),
  );
  invariant(resources.length > 0, `${exercise.exercise_id}: missing source locator.`);
  invariant(
    resources.filter(
      (resource) =>
        resource.role === "question_document" &&
        resource.page_start !== undefined &&
        resource.page_end !== undefined,
    ).length === 1,
    `${exercise.exercise_id}: missing official question-document page locator.`,
  );

  const { response_policy: _responsePolicy, marking_mode, ...publicMetadata } =
    metadata;
  return {
    ...publicMetadata,
    source_class: "official_sample",
    marking_mode,
    response_schema: responseSchema,
    content_blocks: [],
    resources,
  };
}

async function main() {
  const [syntheticBank, officialBank, sourceCatalog, publicAllowlist] =
    await Promise.all([
    readJson(paths.syntheticBank),
    readJson(paths.officialBank),
    readJson(paths.sourceCatalog),
    readJson(paths.publicAllowlist),
  ]);

  invariant(
    publicAllowlist.schema_version === "official-public-allowlist.v1",
    "Unexpected public allowlist schema.",
  );

  invariant(
    syntheticBank.schema_version === "bank.v1" &&
      syntheticBank.exercises.length === 4 &&
      syntheticBank.private_only === false &&
      syntheticBank.pack_id === publicAllowlist.synthetic_bank.pack_id &&
      syntheticBank.parser?.id === publicAllowlist.synthetic_bank.parser_id &&
      syntheticBank.parser?.version ===
        publicAllowlist.synthetic_bank.parser_version,
    "Expected exactly four committed synthetic exercises.",
  );
  invariant(
    officialBank.schema_version === "bank.v1" &&
      officialBank.exercises.length === 29 &&
      officialBank.private_only === true &&
      officialBank.pack_id === publicAllowlist.official_bank.pack_id &&
      officialBank.parser?.id === publicAllowlist.official_bank.parser_id &&
      officialBank.parser?.version ===
        publicAllowlist.official_bank.parser_version,
    "Expected exactly 29 locally generated official exercise shells.",
  );
  invariant(
    sourceCatalog.schema_version === "source-catalog.v1" &&
      sourceCatalog.catalog_id === publicAllowlist.source_catalog.catalog_id &&
      sourceCatalog.version === publicAllowlist.source_catalog.version,
    "Unexpected official source catalog schema.",
  );

  const catalogFingerprint = sourceCatalogFingerprint(sourceCatalog);
  invariant(
    catalogFingerprint === publicAllowlist.source_catalog.fingerprint &&
      officialBank.parser.catalog_fingerprint === catalogFingerprint &&
      officialBank.provenance?.catalog_fingerprint === catalogFingerprint &&
      officialBank.provenance?.catalog_id === sourceCatalog.catalog_id,
    "Official bank provenance does not match the locked source catalog.",
  );

  for (const asset of sourceCatalog.assets) {
    invariant(
      officialBank.provenance?.asset_sha256?.[asset.asset_id] === asset.sha256,
      `Official bank provenance hash mismatch for ${asset.asset_id}.`,
    );
  }

  const assetById = new Map(
    sourceCatalog.assets.map((asset) => [asset.asset_id, asset]),
  );
  invariant(
    assetById.size === sourceCatalog.assets.length,
    "Official source asset IDs must be unique.",
  );

  const approvedExerciseIds = Object.keys(publicAllowlist.exercises).sort();
  const approvedResourceExerciseIds = Object.keys(
    publicAllowlist.exercise_resources,
  ).sort();
  const officialExerciseIds = officialBank.exercises
    .map((exercise) => exercise.exercise_id)
    .sort();
  invariant(
    approvedExerciseIds.length === 29 &&
      canonicalJson(approvedResourceExerciseIds) ===
        canonicalJson(approvedExerciseIds) &&
      canonicalJson(officialExerciseIds) === canonicalJson(approvedExerciseIds),
    "Official exercise IDs do not exactly match the reviewed public allowlist.",
  );

  const items = [
    ...syntheticBank.exercises.map(buildSyntheticItem),
    ...officialBank.exercises.map((exercise) =>
      buildOfficialItem(
        exercise,
        assetById,
        publicAllowlist.exercises,
        publicAllowlist.resources,
        publicAllowlist.exercise_resources,
      ),
    ),
  ];
  invariant(
    new Set(items.map((item) => item.exercise_id)).size === 33,
    "Public exercise IDs must be unique.",
  );

  const catalog = { schema_version: "catalog.v1", items };
  await mkdir(dirname(paths.output), { recursive: true });
  await writeFile(paths.output, `${JSON.stringify(catalog, null, 2)}\n`, "utf8");
  console.log(`Wrote ${items.length} public-safe catalog items to ${paths.output}.`);
}

await main();
