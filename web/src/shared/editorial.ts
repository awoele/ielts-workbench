import { z } from "zod";

const IdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[A-Za-z0-9][A-Za-z0-9:._-]*$/u);

const EditorialSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

const TimestampSchema = z.iso.datetime({ offset: true });

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".").map((part) => Number(part));
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  const [first = -1, second = -1] = parts;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

function isAllowedEditorialUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLocaleLowerCase("en");
    const compactIpv6 = hostname.replace(/^\[|\]$/gu, "");
    return (
      url.protocol === "https:" &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      hostname !== "localhost" &&
      !hostname.endsWith(".localhost") &&
      !hostname.endsWith(".local") &&
      !isPrivateIpv4(hostname) &&
      compactIpv6 !== "::" &&
      compactIpv6 !== "::1" &&
      !compactIpv6.startsWith("fc") &&
      !compactIpv6.startsWith("fd") &&
      !compactIpv6.startsWith("fe8") &&
      !compactIpv6.startsWith("fe9") &&
      !compactIpv6.startsWith("fea") &&
      !compactIpv6.startsWith("feb")
    );
  } catch {
    return false;
  }
}

export const EditorialHttpsUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isAllowedEditorialUrl, {
    message: "Editorial sources must use a public HTTPS URL.",
  });

export const EditorialBaselineBandSchema = z
  .number()
  .min(3)
  .max(9)
  .refine((value) => Number.isInteger(value * 2), {
    message: "Baseline band must use half-band steps.",
  });

export const EditorialSearchRequestSchema = z.strictObject({
  query: z.string().trim().min(2).max(120),
  page_size: z.number().int().min(1).max(20).default(10),
});

export const EditorialSearchResultSchema = z.strictObject({
  id: IdentifierSchema,
  title: z.string().trim().min(1).max(500),
  url: EditorialHttpsUrlSchema,
  source: z.string().trim().min(1).max(180),
  snippet: z.string().trim().min(1).max(1_200),
  discovered_at: TimestampSchema,
});

export const EditorialSearchResponseSchema = z.strictObject({
  schema_version: z.literal("editorial-search.v1"),
  query: z.string().trim().min(2).max(120),
  results: z.array(EditorialSearchResultSchema).max(20),
});

export const EditorialGenerationStateSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
]);

export const EditorialGenerationErrorSchema = z.strictObject({
  code: z.string().trim().min(1).max(96),
  message: z.string().trim().min(1).max(500),
  retryable: z.boolean(),
});

export const EditorialGenerationRequestSchema = z.strictObject({
  result_id: IdentifierSchema,
  baseline_band: EditorialBaselineBandSchema,
  learning_focus: z.string().trim().min(1).max(500).nullable().default(null),
});

export const EditorialGenerationJobSchema = z
  .strictObject({
    schema_version: z.literal("editorial-generation.v1"),
    id: IdentifierSchema,
    state: EditorialGenerationStateSchema,
    source_url: EditorialHttpsUrlSchema,
    source_title: z.string().trim().min(1).max(500),
    baseline_band: EditorialBaselineBandSchema,
    learning_focus: z.string().trim().min(1).max(500).nullable(),
    article_slug: EditorialSlugSchema.nullable(),
    error: EditorialGenerationErrorSchema.nullable(),
    created_at: TimestampSchema,
    updated_at: TimestampSchema,
    completed_at: TimestampSchema.nullable(),
  })
  .superRefine((job, context) => {
    const terminal = job.state === "succeeded" || job.state === "failed";
    if (terminal !== (job.completed_at !== null)) {
      context.addIssue({
        code: "custom",
        path: ["completed_at"],
        message: "Only terminal jobs have a completion time.",
      });
    }
    if (job.state === "succeeded") {
      if (job.article_slug === null) {
        context.addIssue({
          code: "custom",
          path: ["article_slug"],
          message: "A successful job must reference an article.",
        });
      }
      if (job.error !== null) {
        context.addIssue({
          code: "custom",
          path: ["error"],
          message: "A successful job cannot contain an error.",
        });
      }
    }
    if (job.state === "failed" && job.error === null) {
      context.addIssue({
        code: "custom",
        path: ["error"],
        message: "A failed job must contain a safe error.",
      });
    }
    if (!terminal && (job.article_slug !== null || job.error !== null)) {
      context.addIssue({
        code: "custom",
        path: ["state"],
        message: "A pending job cannot contain a terminal result.",
      });
    }
  });

export const EditorialGenerationResponseSchema = z.strictObject({
  job: EditorialGenerationJobSchema,
});

export const EditorialArticleStatusSchema = z.enum([
  "generating",
  "ready",
  "failed",
]);

export const EditorialArticleSummarySchema = z.strictObject({
  slug: EditorialSlugSchema,
  title_en: z.string().trim().min(1).max(500),
  title_zh: z.string().trim().min(1).max(500),
  source_url: EditorialHttpsUrlSchema,
  source_name: z.string().trim().min(1).max(180),
  status: EditorialArticleStatusSchema,
  generated_at: TimestampSchema.nullable(),
  updated_at: TimestampSchema,
});

export const EditorialSourceSchema = z.strictObject({
  title: z.string().trim().min(1).max(500),
  url: EditorialHttpsUrlSchema,
  canonical_url: EditorialHttpsUrlSchema,
  publisher: z.string().trim().min(1).max(180),
  author: z.string().trim().min(1).max(240).nullable(),
  published_at: TimestampSchema.nullable(),
  citation: z.string().trim().min(1).max(800),
});

export const EditorialReaderEntrySchema = z.strictObject({
  id: IdentifierSchema,
  learning_text_en: z.string().trim().min(1).max(2_400),
  learning_text_zh: z.string().trim().min(1).max(2_400),
  source_excerpt: z.string().trim().max(600).nullable(),
  language_note_zh: z.string().trim().min(1).max(1_200),
  writing_note_zh: z.string().trim().min(1).max(1_200),
});

export const EditorialReaderChapterSchema = z.strictObject({
  id: IdentifierSchema,
  kicker_en: z.string().trim().min(1).max(120),
  heading_en: z.string().trim().min(1).max(500),
  heading_zh: z.string().trim().min(1).max(500),
  entries: z.array(EditorialReaderEntrySchema).min(1).max(12),
});

// Kept as the public section name used by the reader UI and generator schema.
export const EditorialReaderSectionSchema = EditorialReaderChapterSchema;

export const EditorialToolkitItemSchema = z.strictObject({
  id: IdentifierSchema,
  label_en: z.string().trim().min(1).max(80),
  title_zh: z.string().trim().min(1).max(180),
  body_zh: z.string().trim().min(1).max(700),
});

export const EditorialArticleMapItemSchema = z.strictObject({
  section_id: IdentifierSchema,
  role_zh: z.string().trim().min(1).max(240),
  key_point_zh: z.string().trim().min(1).max(700),
});

export const EditorialExpressionItemSchema = z.strictObject({
  id: IdentifierSchema,
  kind: z.enum(["word", "phrase", "sentence"]),
  target: z.string().trim().min(1).max(240),
  meaning_zh: z.string().trim().min(1).max(500),
  usage_zh: z.string().trim().min(1).max(700),
  source_entry_id: IdentifierSchema,
});

export const EditorialVocabularyItemSchema = EditorialExpressionItemSchema;

export const EditorialReaderDocumentSchema = z
  .strictObject({
    schema_version: z.literal("editorial-reader.v1"),
    article_slug: EditorialSlugSchema,
    source: EditorialSourceSchema,
    title_en: z.string().trim().min(1).max(500),
    title_zh: z.string().trim().min(1).max(500),
    dek_zh: z.string().trim().min(1).max(1_000),
    baseline_band: EditorialBaselineBandSchema,
    level_note_zh: z.string().trim().min(1).max(700),
    toolkit: z.array(EditorialToolkitItemSchema).min(2).max(8),
    sections: z.array(EditorialReaderSectionSchema).min(1).max(8),
    article_map: z.array(EditorialArticleMapItemSchema).min(1).max(8),
    expression_bank: z.array(EditorialExpressionItemSchema).max(40),
    generated_at: TimestampSchema,
  })
  .superRefine((document, context) => {
    const sectionIds = new Set<string>();
    const entryIds = new Set<string>();
    let excerptCharacters = 0;
    for (const [index, section] of document.sections.entries()) {
      if (sectionIds.has(section.id)) {
        context.addIssue({
          code: "custom",
          path: ["sections", index, "id"],
          message: "Section ids must be unique.",
        });
      }
      sectionIds.add(section.id);
      for (const [entryIndex, entry] of section.entries.entries()) {
        if (entryIds.has(entry.id)) {
          context.addIssue({
            code: "custom",
            path: ["sections", index, "entries", entryIndex, "id"],
            message: "Reader entry ids must be unique.",
          });
        }
        entryIds.add(entry.id);
        excerptCharacters += entry.source_excerpt?.length ?? 0;
      }
    }
    if (excerptCharacters > 2_400) {
      context.addIssue({
        code: "custom",
        path: ["sections"],
        message: "Source excerpts exceed the document limit.",
      });
    }
    const mappedSectionIds = new Set<string>();
    for (const [index, item] of document.article_map.entries()) {
      if (!sectionIds.has(item.section_id) || mappedSectionIds.has(item.section_id)) {
        context.addIssue({
          code: "custom",
          path: ["article_map", index, "section_id"],
          message: "Article map rows must point to unique reader sections.",
        });
      }
      mappedSectionIds.add(item.section_id);
    }
    if (mappedSectionIds.size !== sectionIds.size) {
      context.addIssue({
        code: "custom",
        path: ["article_map"],
        message: "Every reader section requires one article map row.",
      });
    }
    for (const [index, item] of document.expression_bank.entries()) {
      if (!entryIds.has(item.source_entry_id)) {
        context.addIssue({
          code: "custom",
          path: ["expression_bank", index, "source_entry_id"],
          message: "Expressions must point to an existing reader entry.",
        });
      }
    }
  });

export const EditorialAssetSchema = z.strictObject({
  id: IdentifierSchema,
  article_slug: EditorialSlugSchema,
  kind: z.enum(["image", "pdf", "audio", "attachment"]),
  object_key: z
    .string()
    .trim()
    .min(1)
    .max(1_024)
    .regex(/^editorial\/[A-Za-z0-9._/-]+$/u)
    .refine((value) => !value.split("/").includes(".."), {
      message: "Editorial object keys cannot traverse directories.",
    }),
  content_type: z.string().trim().min(1).max(180),
  byte_size: z.number().int().nonnegative().max(100 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  created_at: TimestampSchema,
});

export const EditorialImportRequestSchema = z
  .strictObject({
    document: EditorialReaderDocumentSchema,
    assets: z.array(EditorialAssetSchema).max(100).default([]),
  })
  .superRefine((request, context) => {
    const assetIds = new Set<string>();
    const objectKeys = new Set<string>();
    for (const [index, asset] of request.assets.entries()) {
      if (asset.article_slug !== request.document.article_slug) {
        context.addIssue({
          code: "custom",
          path: ["assets", index, "article_slug"],
          message: "Imported assets must belong to the reader article.",
        });
      }
      if (assetIds.has(asset.id)) {
        context.addIssue({
          code: "custom",
          path: ["assets", index, "id"],
          message: "Imported asset ids must be unique.",
        });
      }
      if (objectKeys.has(asset.object_key)) {
        context.addIssue({
          code: "custom",
          path: ["assets", index, "object_key"],
          message: "Imported asset object keys must be unique.",
        });
      }
      assetIds.add(asset.id);
      objectKeys.add(asset.object_key);
    }
  });

export const EditorialImportResponseSchema = z.strictObject({
  schema_version: z.literal("editorial-import.v1"),
  article: EditorialArticleSummarySchema,
  assets: z.array(EditorialAssetSchema).max(100),
  document_sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  imported_at: TimestampSchema,
});

export const EditorialArticleListResponseSchema = z.strictObject({
  schema_version: z.literal("editorial-article-list.v1"),
  articles: z.array(EditorialArticleSummarySchema).max(100),
});

export const EditorialArticleResponseSchema = z.strictObject({
  schema_version: z.literal("editorial-article.v1"),
  article: EditorialArticleSummarySchema,
  document: EditorialReaderDocumentSchema,
  assets: z.array(EditorialAssetSchema).max(100),
});

export const EditorialErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().trim().min(1).max(96),
    message: z.string().trim().min(1).max(500),
    fields: z.record(z.string(), z.string().max(500)).optional(),
  }),
});

export type EditorialSearchRequest = z.infer<
  typeof EditorialSearchRequestSchema
>;
export type EditorialSearchResult = z.infer<
  typeof EditorialSearchResultSchema
>;
export type EditorialSearchResponse = z.infer<
  typeof EditorialSearchResponseSchema
>;
export type EditorialGenerationRequest = z.infer<
  typeof EditorialGenerationRequestSchema
>;
export type EditorialGenerationJob = z.infer<
  typeof EditorialGenerationJobSchema
>;
export type EditorialArticleSummary = z.infer<
  typeof EditorialArticleSummarySchema
>;
export type EditorialReaderDocument = z.infer<
  typeof EditorialReaderDocumentSchema
>;
export type EditorialAsset = z.infer<typeof EditorialAssetSchema>;
export type EditorialImportRequest = z.infer<
  typeof EditorialImportRequestSchema
>;
export type EditorialImportResponse = z.infer<
  typeof EditorialImportResponseSchema
>;
