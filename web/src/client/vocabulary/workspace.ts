import { z } from "zod";

import { EditorialHttpsUrlSchema } from "../../shared/editorial";
import type { ReviewSource } from "../study-loop/model";

export const VOCABULARY_WORKSPACE_STORAGE_KEY =
  "ielts-workbench.vocabulary-workspace.v2";
export const LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY =
  "ielts-workbench.vocabulary-workspace.v1";
export const VOCABULARY_WORKSPACE_SCHEMA_VERSION =
  "vocabulary-workspace.v2";
export const LEGACY_VOCABULARY_WORKSPACE_SCHEMA_VERSION =
  "vocabulary-workspace.v1";
export const VOCABULARY_MATERIAL_LIMIT = 10;
export const VOCABULARY_MATERIAL_TEXT_LIMIT = 32_000;
export const VOCABULARY_CARD_LIMIT = 500;
export const VOCABULARY_REVIEW_EVENT_LIMIT = 5_000;
export const VOCABULARY_RECALL_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

export type VocabularyWorkspaceStorage = Pick<
  Storage,
  "getItem" | "removeItem" | "setItem"
>;

const TimestampSchema = z.iso.datetime({ offset: true });
const IdentifierSchema = z.string().trim().min(1).max(180);
const ReviewPointerIdentifierSchema = z.string().trim().min(1).max(256);
const HalfBandSchema = z
  .number()
  .min(3)
  .max(8.5)
  .refine((value) => Number.isInteger(value * 2), {
    message: "Study baselines must use half-band steps.",
  });

export const StudyLevelInputSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("ielts"),
    score: z.number().min(0).max(9),
  }),
  z
    .strictObject({
      kind: z.literal("gaokao"),
      score: z.number().nonnegative(),
      max_score: z.number().positive().max(750).default(150),
    })
    .refine((value) => value.score <= value.max_score, {
      path: ["score"],
      message: "Gaokao score cannot exceed its maximum score.",
    }),
  z.strictObject({
    kind: z.literal("cet4"),
    score: z.number().min(0).max(710),
  }),
  z.strictObject({
    kind: z.literal("cet6"),
    score: z.number().min(0).max(710),
  }),
  z.strictObject({ kind: z.literal("none") }),
]);

export type StudyLevelInput = z.input<typeof StudyLevelInputSchema>;
type ParsedStudyLevelInput = z.output<typeof StudyLevelInputSchema>;

const IeltsBaselineSchema = z.strictObject({
  kind: z.literal("ielts"),
  score: z.number().min(0).max(9),
  study_base_band: HalfBandSchema,
  updated_at: TimestampSchema,
});
const GaokaoBaselineSchema = z.strictObject({
  kind: z.literal("gaokao"),
  score: z.number().nonnegative(),
  max_score: z.number().positive().max(750),
  study_base_band: HalfBandSchema,
  updated_at: TimestampSchema,
});
const Cet4BaselineSchema = z.strictObject({
  kind: z.literal("cet4"),
  score: z.number().min(0).max(710),
  study_base_band: HalfBandSchema,
  updated_at: TimestampSchema,
});
const Cet6BaselineSchema = z.strictObject({
  kind: z.literal("cet6"),
  score: z.number().min(0).max(710),
  study_base_band: HalfBandSchema,
  updated_at: TimestampSchema,
});
const NoBaselineSchema = z.strictObject({
  kind: z.literal("none"),
  study_base_band: z.literal(4),
  updated_at: TimestampSchema,
});

export const VocabularyBaselineSchema = z
  .discriminatedUnion("kind", [
    IeltsBaselineSchema,
    GaokaoBaselineSchema,
    Cet4BaselineSchema,
    Cet6BaselineSchema,
    NoBaselineSchema,
  ])
  .superRefine((baseline, context) => {
    const input: StudyLevelInput =
      baseline.kind === "none"
        ? { kind: "none" }
        : baseline.kind === "gaokao"
          ? {
              kind: "gaokao",
              score: baseline.score,
              max_score: baseline.max_score,
            }
          : { kind: baseline.kind, score: baseline.score };

    if (estimateStudyBase(input) !== baseline.study_base_band) {
      context.addIssue({
        code: "custom",
        path: ["study_base_band"],
        message: "Stored study baseline does not match its score evidence.",
      });
    }
  });

export const VocabularyMaterialSourceSchema = z.enum(["paste", "txt", "md"]);

export const VocabularyMaterialSchema = z.strictObject({
  id: IdentifierSchema,
  title: z.string().trim().min(1).max(180),
  text: z
    .string()
    .max(VOCABULARY_MATERIAL_TEXT_LIMIT)
    .refine((value) => value.trim().length > 0, {
      message: "Material text cannot be blank.",
    }),
  source_type: VocabularyMaterialSourceSchema,
  file_name: z.string().trim().min(1).max(260).optional(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});

export const VocabularyCardKindSchema = z.enum([
  "word",
  "phrase",
  "sentence",
]);
export const VocabularyCardOriginSchema = z.enum(["ai", "manual"]);
export const VocabularyCardStateSchema = z.enum(["new", "learning", "known"]);
export const VocabularyReviewOutcomeSchema = z.enum(["again", "remembered"]);

const ReviewSourceSchema: z.ZodType<ReviewSource> = z.discriminatedUnion(
  "kind",
  [
    z.strictObject({
      kind: z.literal("attempt-question"),
      attemptId: ReviewPointerIdentifierSchema,
      contentId: ReviewPointerIdentifierSchema,
      questionId: ReviewPointerIdentifierSchema,
      questionNumber: z.number().int().positive(),
      taskType: z.string().trim().min(1).max(180).nullable(),
    }),
    z.strictObject({
      kind: z.literal("material"),
      materialId: IdentifierSchema,
    }),
    z.strictObject({ kind: z.literal("manual") }),
    z.strictObject({
      kind: z.literal("editorial-paragraph"),
      articleSlug: ReviewPointerIdentifierSchema,
      paragraphId: ReviewPointerIdentifierSchema,
      sourceUrl: EditorialHttpsUrlSchema.optional(),
    }),
  ],
);

const CardContentFields = {
  kind: VocabularyCardKindSchema,
  target: z.string().trim().min(1).max(240),
  meaning_en: z.string().trim().max(500).default(""),
  meaning_zh: z.string().trim().max(500).default(""),
  source_excerpt: z.string().trim().max(500).default(""),
  example: z.string().trim().max(500).default(""),
  collocations: z
    .array(z.string().trim().min(1).max(160))
    .max(8)
    .default([]),
  common_confusion: z.string().trim().max(500).default(""),
  recall_prompt: z.string().trim().max(500).default(""),
  origin: VocabularyCardOriginSchema,
} as const;

const LegacyVocabularyCardSchema = z.strictObject({
  id: IdentifierSchema,
  material_id: IdentifierSchema.nullable(),
  ...CardContentFields,
  state: VocabularyCardStateSchema,
  review_count: z.number().int().nonnegative(),
  last_reviewed_at: TimestampSchema.optional(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});

export const VocabularyCardSchema = z.strictObject({
  id: IdentifierSchema,
  material_id: IdentifierSchema.nullable(),
  ...CardContentFields,
  source: ReviewSourceSchema,
  state: VocabularyCardStateSchema,
  review_count: z.number().int().nonnegative(),
  successful_reviews: z.number().int().nonnegative(),
  due_at: TimestampSchema,
  last_reviewed_at: TimestampSchema.optional(),
  created_at: TimestampSchema,
  updated_at: TimestampSchema,
});

export const VocabularyReviewEventSchema = z.strictObject({
  id: IdentifierSchema,
  card_id: IdentifierSchema,
  outcome: VocabularyReviewOutcomeSchema,
  reviewed_at: TimestampSchema,
  source: ReviewSourceSchema,
  successful_reviews_before: z.number().int().nonnegative(),
  successful_reviews_after: z.number().int().nonnegative(),
  next_due_at: TimestampSchema,
});

const LegacyVocabularyWorkspaceSchema = z
  .strictObject({
    schema_version: z.literal(LEGACY_VOCABULARY_WORKSPACE_SCHEMA_VERSION),
    baseline: VocabularyBaselineSchema,
    materials: z.array(VocabularyMaterialSchema).max(VOCABULARY_MATERIAL_LIMIT),
    cards: z.array(LegacyVocabularyCardSchema).max(VOCABULARY_CARD_LIMIT),
    updated_at: TimestampSchema,
  })
  .superRefine((workspace, context) => {
    validateWorkspaceRelations(workspace, (path, message) => {
      context.addIssue({ code: "custom", path, message });
    });
  });

export const VocabularyWorkspaceSchema = z
  .strictObject({
    schema_version: z.literal(VOCABULARY_WORKSPACE_SCHEMA_VERSION),
    baseline: VocabularyBaselineSchema,
    materials: z.array(VocabularyMaterialSchema).max(VOCABULARY_MATERIAL_LIMIT),
    cards: z.array(VocabularyCardSchema).max(VOCABULARY_CARD_LIMIT),
    review_events: z
      .array(VocabularyReviewEventSchema)
      .max(VOCABULARY_REVIEW_EVENT_LIMIT),
    updated_at: TimestampSchema,
  })
  .superRefine((workspace, context) => {
    const materialIds = validateWorkspaceRelations(
      workspace,
      (path, message) => {
        context.addIssue({ code: "custom", path, message });
      },
    );
    for (const [index, card] of workspace.cards.entries()) {
      if (
        card.material_id !== null &&
        (card.source.kind !== "material" ||
          card.source.materialId !== card.material_id)
      ) {
        context.addIssue({
          code: "custom",
          path: ["cards", index, "source"],
          message: "A material-linked card requires the same material source.",
        });
      }
      if (
        card.source.kind === "material" &&
        (card.material_id !== card.source.materialId ||
          !materialIds.has(card.source.materialId))
      ) {
        context.addIssue({
          code: "custom",
          path: ["cards", index, "source"],
          message: "A material source must reference the linked stored material.",
        });
      }
    }

    const eventIds = new Set<string>();
    for (const [index, event] of workspace.review_events.entries()) {
      if (eventIds.has(event.id)) {
        context.addIssue({
          code: "custom",
          path: ["review_events", index, "id"],
          message: "Review event ids must be unique.",
        });
      }
      eventIds.add(event.id);
    }
  });

export type VocabularyBaseline = z.infer<typeof VocabularyBaselineSchema>;
export type VocabularyMaterial = z.infer<typeof VocabularyMaterialSchema>;
export type VocabularyMaterialSource = z.infer<
  typeof VocabularyMaterialSourceSchema
>;
export type VocabularyCardKind = z.infer<typeof VocabularyCardKindSchema>;
export type VocabularyCardOrigin = z.infer<typeof VocabularyCardOriginSchema>;
export type VocabularyCardState = z.infer<typeof VocabularyCardStateSchema>;
export type VocabularyReviewOutcome = z.infer<
  typeof VocabularyReviewOutcomeSchema
>;
export type VocabularyCard = z.infer<typeof VocabularyCardSchema>;
export type VocabularyReviewEvent = z.infer<
  typeof VocabularyReviewEventSchema
>;
export type VocabularyWorkspace = z.infer<typeof VocabularyWorkspaceSchema>;
type LegacyVocabularyWorkspace = z.infer<
  typeof LegacyVocabularyWorkspaceSchema
>;
export type LearnerBaseline = VocabularyBaseline;
export type TextMaterial = VocabularyMaterial;
export type VocabularyStorage = VocabularyWorkspaceStorage;

export interface VocabularyMaterialInput {
  title: string;
  text: string;
  source_type: VocabularyMaterialSource;
  file_name?: string;
}

export interface VocabularyCardInput {
  material_id?: string | null;
  source?: ReviewSource;
  kind: VocabularyCardKind;
  target: string;
  meaning_en?: string;
  meaning_zh?: string;
  source_excerpt?: string;
  example?: string;
  collocations?: string[];
  common_confusion?: string;
  recall_prompt?: string;
  origin: VocabularyCardOrigin;
}

export interface VocabularyWorkspaceStore {
  load(): VocabularyWorkspace;
  save(workspace: VocabularyWorkspace): VocabularyWorkspace;
  setBaseline(input: StudyLevelInput): VocabularyWorkspace;
  addMaterial(input: VocabularyMaterialInput): VocabularyWorkspace;
  deleteMaterial(materialId: string): VocabularyWorkspace;
  addCards(
    input: VocabularyCardInput | readonly VocabularyCardInput[],
  ): VocabularyWorkspace;
  deleteCard(cardId: string): VocabularyWorkspace;
  reviewCard(
    cardId: string,
    outcome: VocabularyReviewOutcome,
    reviewedAt?: string,
  ): VocabularyWorkspace;
  clear(): VocabularyWorkspace;
}

export class VocabularyWorkspaceReadError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "VocabularyWorkspaceReadError";
  }
}

function floorToHalf(value: number): number {
  return Math.floor(value * 2) / 2;
}

function estimateGaokao(percentage: number): number {
  if (percentage < 0.4) return 3;
  if (percentage < 0.5) return 3.5;
  if (percentage < 0.6) return 4;
  if (percentage < 0.7) return 4.5;
  if (percentage < 0.8) return 5;
  if (percentage < 0.87) return 5.5;
  if (percentage < 0.94) return 6;
  return 6.5;
}

function estimateCet4(score: number): number {
  if (score < 350) return 3.5;
  if (score < 425) return 4;
  if (score < 500) return 4.5;
  if (score < 550) return 5;
  if (score < 600) return 5.5;
  return 6;
}

function estimateCet6(score: number): number {
  if (score < 350) return 4;
  if (score < 425) return 4.5;
  if (score < 500) return 5;
  if (score < 550) return 5.5;
  if (score < 600) return 6;
  return 6.5;
}

/**
 * Returns a deliberately conservative study difficulty baseline. This is not
 * an official IELTS conversion or a predicted examination score.
 */
export function estimateStudyBase(input: StudyLevelInput): number {
  const parsed: ParsedStudyLevelInput = StudyLevelInputSchema.parse(input);
  switch (parsed.kind) {
    case "ielts":
      return Math.max(3, Math.min(8.5, floorToHalf(parsed.score - 0.5)));
    case "gaokao":
      return estimateGaokao(parsed.score / parsed.max_score);
    case "cet4":
      return estimateCet4(parsed.score);
    case "cet6":
      return estimateCet6(parsed.score);
    case "none":
      return 4;
  }
}

export function nextVocabularyDueAt(
  outcome: VocabularyReviewOutcome,
  successfulReviews: number,
  reviewedAt: string,
): string {
  const parsedOutcome = VocabularyReviewOutcomeSchema.parse(outcome);
  const parsedSuccessfulReviews = z
    .number()
    .int()
    .nonnegative()
    .parse(successfulReviews);
  const parsedReviewedAt = TimestampSchema.parse(reviewedAt);
  const milliseconds =
    parsedOutcome === "again"
      ? 10 * 60 * 1_000
      : VOCABULARY_RECALL_INTERVAL_DAYS[
          Math.min(
            parsedSuccessfulReviews,
            VOCABULARY_RECALL_INTERVAL_DAYS.length - 1,
          )
        ] *
        24 *
        60 *
        60 *
        1_000;
  const dueAt = new Date(Date.parse(parsedReviewedAt) + milliseconds);
  if (Number.isNaN(dueAt.getTime())) {
    throw new RangeError("Vocabulary review due time is outside the supported range.");
  }
  return dueAt.toISOString();
}

export function listDueVocabularyCards(
  workspace: VocabularyWorkspace,
  now: string,
): VocabularyCard[] {
  const parsedNow = TimestampSchema.parse(now);
  const nowMilliseconds = Date.parse(parsedNow);
  return workspace.cards
    .filter((card) => Date.parse(card.due_at) <= nowMilliseconds)
    .sort((left, right) => {
      const dueDifference = Date.parse(left.due_at) - Date.parse(right.due_at);
      return dueDifference !== 0 ? dueDifference : left.id.localeCompare(right.id);
    });
}

function defaultStorage(): Storage {
  if (typeof window === "undefined") {
    throw new Error("Vocabulary workspace requires browser storage.");
  }
  return window.localStorage;
}

function timestamp(): string {
  return new Date().toISOString();
}

let fallbackIdCounter = 0;

function createId(prefix: "card" | "material" | "review-event"): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid !== undefined) {
    return `${prefix}-${uuid}`;
  }

  fallbackIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTarget(target: string): string {
  return target
    .normalize("NFKC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("en-US");
}

function cardIdentity(kind: VocabularyCardKind, target: string): string {
  return `${kind}\u0000${normalizeTarget(target)}`;
}

function validateWorkspaceRelations(
  workspace: {
    readonly materials: readonly { readonly id: string }[];
    readonly cards: readonly {
      readonly id: string;
      readonly material_id: string | null;
      readonly kind: VocabularyCardKind;
      readonly target: string;
    }[];
  },
  addIssue: (
    path: Array<string | number>,
    message: string,
  ) => void,
): Set<string> {
  const materialIds = new Set<string>();
  for (const [index, material] of workspace.materials.entries()) {
    if (materialIds.has(material.id)) {
      addIssue(["materials", index, "id"], "Material ids must be unique.");
    }
    materialIds.add(material.id);
  }

  const cardIds = new Set<string>();
  const cardIdentities = new Set<string>();
  for (const [index, card] of workspace.cards.entries()) {
    if (cardIds.has(card.id)) {
      addIssue(["cards", index, "id"], "Card ids must be unique.");
    }
    cardIds.add(card.id);

    const identity = cardIdentity(card.kind, card.target);
    if (cardIdentities.has(identity)) {
      addIssue(
        ["cards", index, "target"],
        "Card kind and target must be unique.",
      );
    }
    cardIdentities.add(identity);

    if (card.material_id !== null && !materialIds.has(card.material_id)) {
      addIssue(
        ["cards", index, "material_id"],
        "A card can only reference a stored material.",
      );
    }
  }

  return materialIds;
}

function emptyWorkspace(now = timestamp()): VocabularyWorkspace {
  return {
    schema_version: VOCABULARY_WORKSPACE_SCHEMA_VERSION,
    baseline: {
      kind: "none",
      study_base_band: 4,
      updated_at: now,
    },
    materials: [],
    cards: [],
    review_events: [],
    updated_at: now,
  };
}

function migrateLegacyWorkspace(
  legacy: LegacyVocabularyWorkspace,
): VocabularyWorkspace {
  return VocabularyWorkspaceSchema.parse({
    schema_version: VOCABULARY_WORKSPACE_SCHEMA_VERSION,
    baseline: legacy.baseline,
    materials: legacy.materials,
    cards: legacy.cards.map((card) => ({
      ...card,
      source:
        card.material_id === null
          ? { kind: "manual" as const }
          : {
              kind: "material" as const,
              materialId: card.material_id,
            },
      successful_reviews: 0,
      due_at: card.last_reviewed_at ?? card.created_at,
    })),
    review_events: [],
    updated_at: legacy.updated_at,
  });
}

function readWorkspace(storage: VocabularyWorkspaceStorage): VocabularyWorkspace {
  let serialized: string | null;
  try {
    serialized = storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY);
  } catch {
    return emptyWorkspace();
  }

  if (serialized !== null) {
    try {
      const parsed = VocabularyWorkspaceSchema.safeParse(JSON.parse(serialized));
      return parsed.success ? parsed.data : emptyWorkspace();
    } catch {
      return emptyWorkspace();
    }
  }

  let legacySerialized: string | null;
  try {
    legacySerialized = storage.getItem(
      LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY,
    );
  } catch {
    return emptyWorkspace();
  }
  if (legacySerialized === null) return emptyWorkspace();

  try {
    const parsed = LegacyVocabularyWorkspaceSchema.safeParse(
      JSON.parse(legacySerialized),
    );
    if (!parsed.success) return emptyWorkspace();

    const migrated = migrateLegacyWorkspace(parsed.data);
    try {
      storage.setItem(
        VOCABULARY_WORKSPACE_STORAGE_KEY,
        JSON.stringify(migrated),
      );
    } catch {
      // The valid in-memory migration remains usable. The legacy bytes are
      // deliberately left untouched and can be retried on the next load.
    }
    return migrated;
  } catch {
    return emptyWorkspace();
  }
}

function baselineFromInput(
  input: StudyLevelInput,
  now: string,
): VocabularyBaseline {
  const parsed = StudyLevelInputSchema.parse(input);
  const studyBaseBand = estimateStudyBase(parsed);
  switch (parsed.kind) {
    case "ielts":
    case "cet4":
    case "cet6":
      return {
        kind: parsed.kind,
        score: parsed.score,
        study_base_band: studyBaseBand,
        updated_at: now,
      };
    case "gaokao":
      return {
        kind: "gaokao",
        score: parsed.score,
        max_score: parsed.max_score,
        study_base_band: studyBaseBand,
        updated_at: now,
      };
    case "none":
      return {
        kind: "none",
        study_base_band: 4,
        updated_at: now,
      };
  }
}

export function createVocabularyWorkspaceStore(
  storage: VocabularyWorkspaceStorage = defaultStorage(),
): VocabularyWorkspaceStore {
  function save(workspace: VocabularyWorkspace): VocabularyWorkspace {
    const parsed = VocabularyWorkspaceSchema.parse(workspace);
    let currentSerialized: string | null;
    try {
      currentSerialized = storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY);
    } catch (error) {
      throw new VocabularyWorkspaceReadError(
        "Vocabulary workspace is not readable and was not overwritten.",
        { cause: error },
      );
    }
    if (currentSerialized !== null) {
      try {
        const current = VocabularyWorkspaceSchema.safeParse(
          JSON.parse(currentSerialized),
        );
        if (!current.success) {
          throw new VocabularyWorkspaceReadError(
            "Stored vocabulary workspace does not match the current schema and was not overwritten.",
            { cause: current.error },
          );
        }
      } catch (error) {
        if (error instanceof VocabularyWorkspaceReadError) throw error;
        throw new VocabularyWorkspaceReadError(
          "Stored vocabulary workspace is not valid JSON and was not overwritten.",
          { cause: error },
        );
      }
    }
    storage.setItem(VOCABULARY_WORKSPACE_STORAGE_KEY, JSON.stringify(parsed));
    return parsed;
  }

  function nextWorkspace(
    current: VocabularyWorkspace,
    changes: Partial<
      Pick<
        VocabularyWorkspace,
        "baseline" | "cards" | "materials" | "review_events"
      >
    >,
    now = timestamp(),
  ): VocabularyWorkspace {
    return {
      ...current,
      ...changes,
      updated_at: now,
    };
  }

  return {
    load() {
      return readWorkspace(storage);
    },

    save,

    setBaseline(input) {
      const current = readWorkspace(storage);
      const now = timestamp();
      return save(
        nextWorkspace(
          current,
          { baseline: baselineFromInput(input, now) },
          now,
        ),
      );
    },

    addMaterial(input) {
      const current = readWorkspace(storage);
      if (current.materials.length >= VOCABULARY_MATERIAL_LIMIT) {
        throw new RangeError(
          `Vocabulary workspace can store at most ${VOCABULARY_MATERIAL_LIMIT} materials.`,
        );
      }

      const now = timestamp();
      const material = VocabularyMaterialSchema.parse({
        ...input,
        id: createId("material"),
        created_at: now,
        updated_at: now,
      });
      return save(
        nextWorkspace(current, {
          materials: [...current.materials, material],
        }),
      );
    },

    deleteMaterial(materialId) {
      const current = readWorkspace(storage);
      const normalizedId = materialId.trim();
      return save(
        nextWorkspace(current, {
          materials: current.materials.filter(
            (material) => material.id !== normalizedId,
          ),
          cards: current.cards.filter(
            (card) => card.material_id !== normalizedId,
          ),
        }),
      );
    },

    addCards(input) {
      const current = readWorkspace(storage);
      const inputs = Array.isArray(input) ? input : [input];
      const existingIdentities = new Set(
        current.cards.map((card) => cardIdentity(card.kind, card.target)),
      );
      const materialIds = new Set(
        current.materials.map((material) => material.id),
      );
      const now = timestamp();
      const newCards: VocabularyCard[] = [];

      for (const rawCard of inputs) {
        const cardInput = z
          .strictObject({
            material_id: IdentifierSchema.nullable().optional(),
            source: ReviewSourceSchema.optional(),
            ...CardContentFields,
          })
          .parse(rawCard);
        const materialId = cardInput.material_id ?? null;
        if (materialId !== null && !materialIds.has(materialId)) {
          throw new Error(`Vocabulary material not found: ${materialId}`);
        }

        const identity = cardIdentity(cardInput.kind, cardInput.target);
        if (existingIdentities.has(identity)) {
          continue;
        }
        existingIdentities.add(identity);
        newCards.push(
          VocabularyCardSchema.parse({
            ...cardInput,
            material_id: materialId,
            source:
              cardInput.source ??
              (materialId === null
                ? { kind: "manual" as const }
                : { kind: "material" as const, materialId }),
            id: createId("card"),
            state: "new",
            review_count: 0,
            successful_reviews: 0,
            due_at: now,
            created_at: now,
            updated_at: now,
          }),
        );
      }

      if (current.cards.length + newCards.length > VOCABULARY_CARD_LIMIT) {
        throw new RangeError(
          `Vocabulary workspace can store at most ${VOCABULARY_CARD_LIMIT} cards.`,
        );
      }
      if (newCards.length === 0) {
        return current;
      }

      return save(
        nextWorkspace(current, { cards: [...current.cards, ...newCards] }),
      );
    },

    deleteCard(cardId) {
      const current = readWorkspace(storage);
      const normalizedId = cardId.trim();
      return save(
        nextWorkspace(current, {
          cards: current.cards.filter((card) => card.id !== normalizedId),
        }),
      );
    },

    reviewCard(cardId, outcome, reviewedAt) {
      const current = readWorkspace(storage);
      const normalizedId = cardId.trim();
      const parsedOutcome = VocabularyReviewOutcomeSchema.parse(outcome);
      const card = current.cards.find((item) => item.id === normalizedId);
      if (card === undefined) {
        throw new Error(`Vocabulary card not found: ${normalizedId}`);
      }

      const now = TimestampSchema.parse(reviewedAt ?? timestamp());
      const successfulReviewsAfter =
        parsedOutcome === "remembered"
          ? card.successful_reviews + 1
          : 0;
      const dueAt = nextVocabularyDueAt(
        parsedOutcome,
        card.successful_reviews,
        now,
      );
      const event = VocabularyReviewEventSchema.parse({
        id: createId("review-event"),
        card_id: card.id,
        outcome: parsedOutcome,
        reviewed_at: now,
        source: card.source,
        successful_reviews_before: card.successful_reviews,
        successful_reviews_after: successfulReviewsAfter,
        next_due_at: dueAt,
      });
      const reviewEvents = [...current.review_events, event]
        .sort((left, right) => {
          const timeDifference =
            Date.parse(left.reviewed_at) - Date.parse(right.reviewed_at);
          return timeDifference !== 0
            ? timeDifference
            : left.id.localeCompare(right.id);
        })
        .slice(-VOCABULARY_REVIEW_EVENT_LIMIT);

      return save(
        nextWorkspace(
          current,
          {
            cards: current.cards.map((card) =>
              card.id === normalizedId
                ? {
                    ...card,
                    state:
                      parsedOutcome === "remembered"
                        ? ("known" as const)
                        : ("learning" as const),
                    review_count: card.review_count + 1,
                    successful_reviews: successfulReviewsAfter,
                    due_at: dueAt,
                    last_reviewed_at: now,
                    updated_at: now,
                  }
                : card,
            ),
            review_events: reviewEvents,
          },
          now,
        ),
      );
    },

    clear() {
      storage.removeItem(VOCABULARY_WORKSPACE_STORAGE_KEY);
      storage.removeItem(LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY);
      return emptyWorkspace();
    },
  };
}
