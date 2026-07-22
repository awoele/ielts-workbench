import { z } from "zod";

import rawAllowlist from "../../content/official-public-allowlist.v1.json";

const ExamVariantSchema = z.enum(["academic", "general_training", "shared"]);
const SkillSchema = z.enum(["listening", "reading", "writing", "speaking"]);
const DifficultySchema = z.enum([
  "introductory",
  "exam_standard",
  "challenging",
  "unspecified",
]);
const MarkingModeSchema = z.enum(["self_review", "coach_review"]);
const ResponsePolicySchema = z.enum([
  "numbered_short_text",
  "essay",
  "speaking_notes",
]);

export function isCanonicalIeltsCdnUrl(value: string): boolean {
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

export function isCanonicalIeltsPublicUrl(value: string): boolean {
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
      !url.pathname.startsWith("/cdn/") &&
      decodeURIComponent(url.pathname) === url.pathname
    );
  } catch {
    return false;
  }
}

const ResourceTupleSchema = z.tuple([
  z.string().refine(isCanonicalIeltsCdnUrl, "Invalid IELTS CDN URL."),
  z.enum(["application/pdf", "audio/mpeg"]),
  z.enum([
    "question_document",
    "question_audio",
    "sample_response_audio",
    "answer_sheet",
    "examiner_commentary",
  ]),
]);

const ExerciseTupleSchema = z.tuple([
  z.string().min(1),
  ExamVariantSchema,
  SkillSchema,
  z.string().min(1),
  z.string().regex(/^[a-z][a-z0-9_]*$/),
  DifficultySchema,
  z.number().int().positive(),
  z.number().int().positive(),
  MarkingModeSchema,
  ResponsePolicySchema,
]);

const ResourceLocatorSchema = z.union([
  z.tuple([z.string().min(1)]),
  z
    .tuple([
      z.string().min(1),
      z.number().int().positive(),
      z.number().int().positive(),
    ])
    .refine((entry) => entry[2] >= entry[1], "Invalid page range."),
]);

const PublicAllowlistSchema = z.strictObject({
  schema_version: z.literal("official-public-allowlist.v1"),
  source_catalog: z.strictObject({
    catalog_id: z.literal("ielts-org-academic-samples-2023-v1"),
    version: z.literal("1.0.0"),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  official_bank: z.strictObject({
    pack_id: z.literal("ielts-org-academic-samples-2023-v1"),
    parser_id: z.literal("ielts-org-academic-2023-static-pages"),
    parser_version: z.literal("1.0.0"),
  }),
  synthetic_bank: z.strictObject({
    pack_id: z.literal("synthetic-four-skill-v1"),
    parser_id: z.literal("synthetic-builder"),
    parser_version: z.literal("1.0.0"),
  }),
  public_urls: z
    .array(
      z
        .string()
        .refine(isCanonicalIeltsPublicUrl, "Invalid IELTS public URL."),
    )
    .default([]),
  resources: z.record(z.string().min(1), ResourceTupleSchema),
  exercise_resources: z.record(
    z.string().min(1),
    z.array(ResourceLocatorSchema).min(1),
  ),
  exercises: z.record(z.string().min(1), ExerciseTupleSchema),
}).superRefine((allowlist, context) => {
  const exerciseIds = Object.keys(allowlist.exercises).sort();
  const resourceExerciseIds = Object.keys(allowlist.exercise_resources).sort();
  if (JSON.stringify(exerciseIds) !== JSON.stringify(resourceExerciseIds)) {
    context.addIssue({
      code: "custom",
      path: ["exercise_resources"],
      message: "Every reviewed exercise requires an exact resource locator list.",
    });
  }

  for (const [exerciseId, locators] of Object.entries(
    allowlist.exercise_resources,
  )) {
    const assetIds = new Set<string>();
    let pagedQuestionDocuments = 0;
    for (const [index, locator] of locators.entries()) {
      const assetId = locator[0];
      const resource = allowlist.resources[assetId];
      if (resource === undefined || assetIds.has(assetId)) {
        context.addIssue({
          code: "custom",
          path: ["exercise_resources", exerciseId, index],
          message: "Resource locators must be unique reviewed assets.",
        });
        continue;
      }
      assetIds.add(assetId);

      const isQuestionDocument = resource[2] === "question_document";
      if (locator.length === 3 && isQuestionDocument) {
        pagedQuestionDocuments += 1;
      } else if (locator.length === 3 || isQuestionDocument) {
        context.addIssue({
          code: "custom",
          path: ["exercise_resources", exerciseId, index],
          message: "Only question documents may carry a required page range.",
        });
      }
    }
    if (pagedQuestionDocuments !== 1) {
      context.addIssue({
        code: "custom",
        path: ["exercise_resources", exerciseId],
        message: "Each official exercise needs one paged question document.",
      });
    }
  }
});

export const officialPublicAllowlist = PublicAllowlistSchema.parse(rawAllowlist);

export type OfficialExerciseMetadata = {
  exercise_id: string;
  title: string;
  exam_variant: z.infer<typeof ExamVariantSchema>;
  skill: z.infer<typeof SkillSchema>;
  part: string;
  task_type: string;
  difficulty: z.infer<typeof DifficultySchema>;
  duration_seconds: number;
  question_count: number;
  marking_mode: z.infer<typeof MarkingModeSchema>;
  response_policy: z.infer<typeof ResponsePolicySchema>;
};

const officialExerciseById = new Map<string, OfficialExerciseMetadata>(
  Object.entries(officialPublicAllowlist.exercises).map(([exerciseId, entry]) => [
    exerciseId,
    {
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
    },
  ]),
);

export function getOfficialExerciseMetadata(
  exerciseId: string,
): OfficialExerciseMetadata | undefined {
  return officialExerciseById.get(exerciseId);
}

export function isExactOfficialResource(resource: {
  asset_id: string;
  url: string;
  media_type: string;
  role: string;
}): boolean {
  const expected = officialPublicAllowlist.resources[resource.asset_id];
  return (
    expected !== undefined &&
    resource.url === expected[0] &&
    resource.media_type === expected[1] &&
    resource.role === expected[2]
  );
}

export function isExactOfficialResourceList(
  exerciseId: string,
  resources: Array<{
    asset_id: string;
    page_start?: number;
    page_end?: number;
  }>,
): boolean {
  const expected = officialPublicAllowlist.exercise_resources[exerciseId];
  if (expected === undefined) {
    return false;
  }
  const actual = resources.map((resource) =>
    resource.page_start === undefined || resource.page_end === undefined
      ? [resource.asset_id]
      : [resource.asset_id, resource.page_start, resource.page_end],
  );
  return JSON.stringify(actual) === JSON.stringify(expected);
}

export function expectedOfficialResponseFields(
  metadata: OfficialExerciseMetadata,
) {
  if (metadata.response_policy === "numbered_short_text") {
    return Array.from({ length: metadata.question_count }, (_, index) => ({
      field_id: `response_${index + 1}`,
      label: `Answer ${index + 1}`,
      kind: "short_text" as const,
      required: false,
      options: [] as string[],
    }));
  }

  if (metadata.response_policy === "essay") {
    return [
      {
        field_id: "essay",
        label: "Response",
        kind: "long_text" as const,
        required: true,
        options: [] as string[],
      },
    ];
  }

  return [
    {
      field_id: "notes",
      label: "Preparation notes",
      kind: "long_text" as const,
      required: false,
      options: [] as string[],
    },
    {
      field_id: "transcript",
      label: "Transcript or speaking notes",
      kind: "long_text" as const,
      required: true,
      options: [] as string[],
    },
  ];
}
