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
  query: z.string().trim().min(2).max(300),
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
  query: z.string().trim().min(2).max(300),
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
  source_url: EditorialHttpsUrlSchema,
  source_title: z.string().trim().min(1).max(500),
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
  publisher: z.string().trim().min(1).max(180),
  published_at: TimestampSchema.nullable(),
});

export const EditorialReaderSectionSchema = z.strictObject({
  id: IdentifierSchema,
  heading_en: z.string().trim().min(1).max(240),
  heading_zh: z.string().trim().min(1).max(240),
  learning_text_en: z.string().trim().min(1).max(2_400),
  learning_text_zh: z.string().trim().min(1).max(2_400),
  source_excerpt: z.string().trim().max(600).nullable(),
  analysis_zh: z.string().trim().min(1).max(1_200),
});

export const EditorialVocabularyItemSchema = z.strictObject({
  id: IdentifierSchema,
  kind: z.enum(["word", "phrase", "sentence"]),
  target: z.string().trim().min(1).max(240),
  meaning_zh: z.string().trim().min(1).max(500),
  note_en: z.string().trim().min(1).max(500),
  example: z.string().trim().min(1).max(500),
  source_section_id: IdentifierSchema,
});

export const EditorialReaderDocumentSchema = z
  .strictObject({
    schema_version: z.literal("editorial-reader.v1"),
    article_slug: EditorialSlugSchema,
    source: EditorialSourceSchema,
    title_en: z.string().trim().min(1).max(500),
    title_zh: z.string().trim().min(1).max(500),
    dek_zh: z.string().trim().min(1).max(1_000),
    baseline_band: EditorialBaselineBandSchema,
    sections: z.array(EditorialReaderSectionSchema).min(1).max(12),
    vocabulary: z.array(EditorialVocabularyItemSchema).max(30),
    generated_at: TimestampSchema,
  })
  .superRefine((document, context) => {
    const sectionIds = new Set<string>();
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
      excerptCharacters += section.source_excerpt?.length ?? 0;
    }
    if (excerptCharacters > 2_400) {
      context.addIssue({
        code: "custom",
        path: ["sections"],
        message: "Source excerpts exceed the document limit.",
      });
    }
    for (const [index, item] of document.vocabulary.entries()) {
      if (!sectionIds.has(item.source_section_id)) {
        context.addIssue({
          code: "custom",
          path: ["vocabulary", index, "source_section_id"],
          message: "Vocabulary must point to an existing section.",
        });
      }
    }
  });

export const EditorialAssetSchema = z.strictObject({
  id: IdentifierSchema,
  article_slug: EditorialSlugSchema,
  kind: z.enum(["image", "pdf", "audio", "attachment"]),
  object_key: z.string().trim().min(1).max(1_024),
  content_type: z.string().trim().min(1).max(180),
  byte_size: z.number().int().nonnegative().max(100 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  created_at: TimestampSchema,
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
