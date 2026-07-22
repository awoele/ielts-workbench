import { z } from "zod";

import {
  expectedOfficialResponseFields,
  getOfficialExerciseMetadata,
  isCanonicalIeltsCdnUrl,
  isExactOfficialResource,
  isExactOfficialResourceList,
} from "./official-catalog-policy";

export const CatalogSkillSchema = z.enum([
  "listening",
  "reading",
  "writing",
  "speaking",
]);

export const CatalogSourceClassSchema = z.enum([
  "synthetic",
  "official_sample",
]);

export const CatalogPresentationModeSchema = z.enum([
  "inline_if_allowed",
  "official_new_tab",
]);

export const CatalogMarkingModeSchema = z.enum([
  "objective",
  "self_review",
  "coach_review",
]);

const ResponseFieldSchema = z.strictObject({
  field_id: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(["short_text", "long_text", "single_choice", "multi_choice"]),
  required: z.boolean(),
  options: z.array(z.string().min(1)),
});

const ResponseSchema = z.strictObject({
  fields: z.array(ResponseFieldSchema).min(1),
});

const TextContentBlockSchema = z.strictObject({
  kind: z.enum(["instructions", "prompt", "cue_card"]),
  text: z.string().min(1),
});

const PassageContentBlockSchema = z.strictObject({
  kind: z.literal("passage"),
  title: z.string().min(1),
  text: z.string().min(1),
});

const QuestionsContentBlockSchema = z.strictObject({
  kind: z.literal("questions"),
  items: z.array(z.string().min(1)).min(1),
});

export const CatalogContentBlockSchema = z.union([
  TextContentBlockSchema,
  PassageContentBlockSchema,
  QuestionsContentBlockSchema,
]);

export const CatalogResourceSchema = z
  .strictObject({
    asset_id: z.string().min(1),
    url: z
      .string()
      .url()
      .refine(
        isCanonicalIeltsCdnUrl,
        "Resource URL must be a canonical IELTS.org CDN URL.",
      ),
    media_type: z.string().min(1),
    role: z.string().min(1),
    presentation_mode: CatalogPresentationModeSchema,
    page_start: z.number().int().positive().optional(),
    page_end: z.number().int().positive().optional(),
  })
  .superRefine((resource, context) => {
    const hasStart = resource.page_start !== undefined;
    const hasEnd = resource.page_end !== undefined;
    if (hasStart !== hasEnd) {
      context.addIssue({
        code: "custom",
        message: "Page bounds must be provided together.",
      });
    }
    if (hasStart && hasEnd && resource.page_end! < resource.page_start!) {
      context.addIssue({
        code: "custom",
        message: "page_end must not precede page_start.",
      });
    }
  });

export const CatalogItemSchema = z
  .strictObject({
    exercise_id: z.string().min(1),
    title: z.string().min(1),
    exam_variant: z.enum(["academic", "general_training", "shared"]),
    skill: CatalogSkillSchema,
    part: z.string().min(1),
    task_type: z.string().min(1),
    difficulty: z.enum([
      "introductory",
      "exam_standard",
      "challenging",
      "unspecified",
    ]),
    duration_seconds: z.number().int().positive(),
    question_count: z.number().int().positive(),
    source_class: CatalogSourceClassSchema,
    marking_mode: CatalogMarkingModeSchema,
    response_schema: ResponseSchema,
    content_blocks: z.array(CatalogContentBlockSchema),
    resources: z.array(CatalogResourceSchema),
  })
  .superRefine((item, context) => {
    if (item.source_class !== "official_sample") {
      return;
    }

    if (item.marking_mode === "objective") {
      context.addIssue({
        code: "custom",
        path: ["marking_mode"],
        message: "Official samples cannot claim objective public marking.",
      });
    }
    if (item.content_blocks.length !== 0) {
      context.addIssue({
        code: "custom",
        path: ["content_blocks"],
        message: "Official prompt content cannot enter the public catalog.",
      });
    }
    if (item.resources.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["resources"],
        message: "Official samples require an IELTS.org source locator.",
      });
    }

    const metadata = getOfficialExerciseMetadata(item.exercise_id);
    if (metadata === undefined) {
      context.addIssue({
        code: "custom",
        path: ["exercise_id"],
        message: "Official exercise is not in the reviewed public allowlist.",
      });
      return;
    }

    const exactMetadataFields = [
      "title",
      "exam_variant",
      "skill",
      "part",
      "task_type",
      "difficulty",
      "duration_seconds",
      "question_count",
      "marking_mode",
    ] as const;
    for (const field of exactMetadataFields) {
      if (item[field] !== metadata[field]) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: `Official ${field} must match the reviewed public allowlist.`,
        });
      }
    }

    const expectedFields = expectedOfficialResponseFields(metadata);
    if (
      JSON.stringify(item.response_schema.fields) !==
      JSON.stringify(expectedFields)
    ) {
      context.addIssue({
        code: "custom",
        path: ["response_schema", "fields"],
        message: "Official response fields must use reviewed generic labels.",
      });
    }

    for (const [index, resource] of item.resources.entries()) {
      if (!isExactOfficialResource(resource)) {
        context.addIssue({
          code: "custom",
          path: ["resources", index],
          message: "Official resource must exactly match the reviewed allowlist.",
        });
      }
    }
    if (!isExactOfficialResourceList(item.exercise_id, item.resources)) {
      context.addIssue({
        code: "custom",
        path: ["resources"],
        message: "Official resources and page locators must exactly match review.",
      });
    }
  });

export const CatalogResponseSchema = z
  .strictObject({
    schema_version: z.literal("catalog.v1"),
    items: z.array(CatalogItemSchema),
  })
  .superRefine((catalog, context) => {
    const ids = new Set<string>();
    for (const [index, item] of catalog.items.entries()) {
      if (ids.has(item.exercise_id)) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "exercise_id"],
          message: "exercise_id must be unique.",
        });
      }
      ids.add(item.exercise_id);
    }
  });

export type CatalogSkill = z.infer<typeof CatalogSkillSchema>;
export type CatalogSourceClass = z.infer<typeof CatalogSourceClassSchema>;
export type CatalogPresentationMode = z.infer<
  typeof CatalogPresentationModeSchema
>;
export type CatalogMarkingMode = z.infer<typeof CatalogMarkingModeSchema>;
export type CatalogContentBlock = z.infer<typeof CatalogContentBlockSchema>;
export type CatalogResource = z.infer<typeof CatalogResourceSchema>;
export type CatalogItem = z.infer<typeof CatalogItemSchema>;
export type CatalogResponse = z.infer<typeof CatalogResponseSchema>;

export function parseCatalog(raw: unknown): CatalogResponse {
  return CatalogResponseSchema.parse(raw);
}
