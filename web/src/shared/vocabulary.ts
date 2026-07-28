import { z } from "zod";

export const VocabularyBaselineBandSchema = z
  .number()
  .min(3)
  .max(9)
  .refine((value) => Number.isInteger(value * 2), {
    message: "Baseline band must use half-band steps.",
  });

export const VocabularyItemKindSchema = z.enum([
  "word",
  "phrase",
  "sentence",
]);

export const VocabularyExtractionItemSchema = z.strictObject({
  kind: VocabularyItemKindSchema,
  target: z.string().trim().min(1).max(240),
  meaning_en: z.string().trim().min(1).max(500),
  meaning_zh: z.string().trim().max(500),
  source_excerpt: z.string().trim().min(1).max(320),
  example: z.string().trim().min(1).max(400),
  collocations: z.array(z.string().trim().min(1).max(160)).max(5),
  common_confusion: z.string().trim().max(400),
  recall_prompt: z.string().trim().min(1).max(400),
});

export const VocabularyExtractionRequestSchema = z.strictObject({
  baseline_band: VocabularyBaselineBandSchema,
  material_title: z.string().trim().max(180).optional(),
  text: z.string().trim().min(40).max(32_000),
  max_items: z.number().int().min(5).max(12).default(10),
});

export const VocabularyExtractionResultSchema = z.strictObject({
  items: z.array(VocabularyExtractionItemSchema).min(1).max(12),
});

export type VocabularyItemKind = z.infer<typeof VocabularyItemKindSchema>;
export type VocabularyExtractionItem = z.infer<
  typeof VocabularyExtractionItemSchema
>;
export type VocabularyExtractionRequest = z.infer<
  typeof VocabularyExtractionRequestSchema
>;

export interface VocabularyExtractionResponse {
  schema_version: "vocabulary-extraction.v1";
  extractor: string;
  model: string;
  baseline_band: number;
  items: VocabularyExtractionItem[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
}
