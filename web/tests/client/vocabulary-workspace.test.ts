import { describe, expect, it } from "vitest";

import {
  createVocabularyWorkspaceStore,
  estimateStudyBase,
  LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY,
  listDueVocabularyCards,
  nextVocabularyDueAt,
  VocabularyWorkspaceReadError,
  VOCABULARY_CARD_LIMIT,
  VOCABULARY_MATERIAL_LIMIT,
  VOCABULARY_MATERIAL_TEXT_LIMIT,
  VOCABULARY_RECALL_INTERVAL_DAYS,
  VOCABULARY_REVIEW_EVENT_LIMIT,
  VOCABULARY_WORKSPACE_SCHEMA_VERSION,
  VOCABULARY_WORKSPACE_STORAGE_KEY,
  type VocabularyCardInput,
} from "../../src/client/vocabulary/workspace";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function card(
  target: string,
  overrides: Partial<VocabularyCardInput> = {},
): VocabularyCardInput {
  return {
    kind: "word",
    target,
    meaning_en: `Meaning of ${target}`,
    meaning_zh: "中文释义",
    source_excerpt: `${target} in a short source sentence.`,
    example: `An original example using ${target}.`,
    collocations: [`use ${target}`],
    common_confusion: "",
    recall_prompt: `What does ${target} mean?`,
    origin: "manual",
    ...overrides,
  };
}

describe("conservative vocabulary study baseline", () => {
  it("places a self-reported IELTS result half a band lower", () => {
    expect(estimateStudyBase({ kind: "ielts", score: 6.5 })).toBe(6);
    expect(estimateStudyBase({ kind: "ielts", score: 9 })).toBe(8.5);
    expect(estimateStudyBase({ kind: "ielts", score: 3 })).toBe(3);
  });

  it("uses conservative Gaokao percentage bands", () => {
    expect(estimateStudyBase({ kind: "gaokao", score: 59, max_score: 150 })).toBe(
      3,
    );
    expect(estimateStudyBase({ kind: "gaokao", score: 90 })).toBe(4.5);
    expect(
      estimateStudyBase({ kind: "gaokao", score: 120, max_score: 150 }),
    ).toBe(5.5);
    expect(
      estimateStudyBase({ kind: "gaokao", score: 141, max_score: 150 }),
    ).toBe(6.5);
  });

  it("keeps CET proxy estimates capped and falls back safely", () => {
    expect(estimateStudyBase({ kind: "cet4", score: 424 })).toBe(4);
    expect(estimateStudyBase({ kind: "cet4", score: 425 })).toBe(4.5);
    expect(estimateStudyBase({ kind: "cet4", score: 600 })).toBe(6);
    expect(estimateStudyBase({ kind: "cet6", score: 424 })).toBe(4.5);
    expect(estimateStudyBase({ kind: "cet6", score: 425 })).toBe(5);
    expect(estimateStudyBase({ kind: "cet6", score: 600 })).toBe(6.5);
    expect(estimateStudyBase({ kind: "none" })).toBe(4);
  });

  it("rejects impossible proxy scores instead of inventing a baseline", () => {
    expect(() =>
      estimateStudyBase({ kind: "gaokao", score: 151, max_score: 150 }),
    ).toThrow();
    expect(() =>
      estimateStudyBase({ kind: "gaokao", score: 80, max_score: 0 }),
    ).toThrow();
    expect(() => estimateStudyBase({ kind: "cet6", score: 711 })).toThrow();
  });
});

describe("local vocabulary workspace", () => {
  it("starts with a versioned, conservative empty workspace", () => {
    const workspace = createVocabularyWorkspaceStore(new MemoryStorage()).load();

    expect(workspace).toMatchObject({
      schema_version: VOCABULARY_WORKSPACE_SCHEMA_VERSION,
      baseline: { kind: "none", study_base_band: 4 },
      materials: [],
      cards: [],
    });
  });

  it("stores the score evidence and its derived baseline", () => {
    const storage = new MemoryStorage();
    const store = createVocabularyWorkspaceStore(storage);

    const workspace = store.setBaseline({ kind: "gaokao", score: 120 });

    expect(workspace.baseline).toMatchObject({
      kind: "gaokao",
      score: 120,
      max_score: 150,
      study_base_band: 5.5,
    });
    expect(
      JSON.parse(storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY)!),
    ).toMatchObject({ schema_version: VOCABULARY_WORKSPACE_SCHEMA_VERSION });
  });

  it("adds identified text materials and preserves their source", () => {
    const store = createVocabularyWorkspaceStore(new MemoryStorage());
    const first = store.addMaterial({
      title: "  An article  ",
      text: "The first source text.",
      source_type: "paste",
    });
    const second = store.addMaterial({
      title: "notes.md",
      text: "# Notes\nA second source.",
      source_type: "md",
      file_name: "notes.md",
    });

    expect(first.materials[0]).toMatchObject({
      title: "An article",
      source_type: "paste",
    });
    expect(second.materials).toHaveLength(2);
    expect(second.materials[0]?.id).not.toBe(second.materials[1]?.id);
    expect(second.materials[1]).toMatchObject({
      source_type: "md",
      file_name: "notes.md",
    });
  });

  it("enforces ten materials and 32,000 characters", () => {
    const materialLimitStore = createVocabularyWorkspaceStore(
      new MemoryStorage(),
    );
    for (let index = 0; index < VOCABULARY_MATERIAL_LIMIT; index += 1) {
      materialLimitStore.addMaterial({
        title: `Material ${index}`,
        text: `Text ${index}`,
        source_type: "paste",
      });
    }
    expect(() =>
      materialLimitStore.addMaterial({
        title: "One too many",
        text: "This must not be stored.",
        source_type: "paste",
      }),
    ).toThrow(RangeError);

    const textLimitStore = createVocabularyWorkspaceStore(new MemoryStorage());
    expect(
      textLimitStore.addMaterial({
        title: "At the limit",
        text: "a".repeat(VOCABULARY_MATERIAL_TEXT_LIMIT),
        source_type: "txt",
      }).materials,
    ).toHaveLength(1);
    expect(() =>
      createVocabularyWorkspaceStore(new MemoryStorage()).addMaterial({
        title: "Over the limit",
        text: "a".repeat(VOCABULARY_MATERIAL_TEXT_LIMIT + 1),
        source_type: "txt",
      }),
    ).toThrow();
  });

  it("adds AI and manual cards while deduplicating kind plus target", () => {
    const store = createVocabularyWorkspaceStore(new MemoryStorage());
    const materialId = store.addMaterial({
      title: "Reading",
      text: "A source passage with meaningful phrases.",
      source_type: "paste",
    }).materials[0]!.id;

    const workspace = store.addCards([
      card("Carry out", {
        material_id: materialId,
        kind: "phrase",
        origin: "ai",
      }),
      card("  CARRY   OUT  ", {
        material_id: materialId,
        kind: "phrase",
        origin: "manual",
      }),
      card("carry out", {
        material_id: materialId,
        kind: "sentence",
      }),
    ]);

    expect(workspace.cards).toHaveLength(2);
    expect(workspace.cards[0]).toMatchObject({
      material_id: materialId,
      kind: "phrase",
      target: "Carry out",
      origin: "ai",
      state: "new",
      review_count: 0,
    });
    expect(workspace.cards[0]?.id).not.toBe(workspace.cards[1]?.id);
  });

  it("rejects missing material references and more than 500 cards atomically", () => {
    const missingMaterialStore = createVocabularyWorkspaceStore(
      new MemoryStorage(),
    );
    expect(() =>
      missingMaterialStore.addCards(
        card("evidence", { material_id: "missing-material" }),
      ),
    ).toThrow(/material not found/iu);
    expect(missingMaterialStore.load().cards).toEqual([]);

    const cardLimitStore = createVocabularyWorkspaceStore(new MemoryStorage());
    const inputs = Array.from(
      { length: VOCABULARY_CARD_LIMIT },
      (_, index) => card(`target ${index}`),
    );
    expect(cardLimitStore.addCards(inputs).cards).toHaveLength(
      VOCABULARY_CARD_LIMIT,
    );
    expect(() => cardLimitStore.addCards(card("one extra target"))).toThrow(
      RangeError,
    );
    expect(cardLimitStore.load().cards).toHaveLength(VOCABULARY_CARD_LIMIT);
  });

  it("uses the approved remembered intervals and again delay", () => {
    const now = "2026-07-29T08:00:00.000Z";

    expect(VOCABULARY_RECALL_INTERVAL_DAYS).toEqual([1, 3, 7, 14, 30]);
    expect(nextVocabularyDueAt("remembered", 0, now)).toBe(
      "2026-07-30T08:00:00.000Z",
    );
    expect(nextVocabularyDueAt("remembered", 1, now)).toBe(
      "2026-08-01T08:00:00.000Z",
    );
    expect(nextVocabularyDueAt("remembered", 4, now)).toBe(
      "2026-08-28T08:00:00.000Z",
    );
    expect(nextVocabularyDueAt("remembered", 40, now)).toBe(
      "2026-08-28T08:00:00.000Z",
    );
    expect(nextVocabularyDueAt("again", 4, now)).toBe(
      "2026-07-29T08:10:00.000Z",
    );
  });

  it("appends one immutable event and schedules from the pre-review count", () => {
    const store = createVocabularyWorkspaceStore(new MemoryStorage());
    const cardId = store.addCards(card("paraphrase")).cards[0]!.id;
    const firstReviewAt = "2026-07-29T08:00:00.000Z";
    const secondReviewAt = "2026-07-30T08:00:00.000Z";
    const againAt = "2026-07-31T08:00:00.000Z";

    const first = store.reviewCard(cardId, "remembered", firstReviewAt);
    const second = store.reviewCard(cardId, "remembered", secondReviewAt);
    const again = store.reviewCard(cardId, "again", againAt);

    expect(first.cards[0]).toMatchObject({
      state: "known",
      review_count: 1,
      successful_reviews: 1,
      last_reviewed_at: firstReviewAt,
      due_at: "2026-07-30T08:00:00.000Z",
    });
    expect(first.review_events).toHaveLength(1);
    expect(first.review_events[0]).toMatchObject({
      card_id: cardId,
      outcome: "remembered",
      reviewed_at: firstReviewAt,
      successful_reviews_before: 0,
      successful_reviews_after: 1,
      next_due_at: "2026-07-30T08:00:00.000Z",
      source: { kind: "manual" },
    });
    expect(second.cards[0]).toMatchObject({
      successful_reviews: 2,
      due_at: "2026-08-02T08:00:00.000Z",
    });
    expect(second.review_events[0]).toEqual(first.review_events[0]);
    expect(second.review_events).toHaveLength(2);
    expect(again.cards[0]).toMatchObject({
      state: "learning",
      review_count: 3,
      successful_reviews: 0,
      due_at: "2026-07-31T08:10:00.000Z",
    });
    expect(again.review_events).toHaveLength(3);
    expect(() => store.reviewCard("missing-card", "remembered")).toThrow(
      /card not found/iu,
    );
  });

  it("lists only due cards in stable due-time order", () => {
    const storage = new MemoryStorage();
    const store = createVocabularyWorkspaceStore(storage);
    const seeded = store.addCards([
      card("due later today"),
      card("future"),
      card("due first"),
    ]);
    store.save({
      ...seeded,
      cards: seeded.cards.map((item) => ({
        ...item,
        due_at:
          item.target === "due first"
            ? "2026-07-29T07:00:00.000Z"
            : item.target === "due later today"
              ? "2026-07-29T08:00:00.000Z"
              : "2026-07-30T08:00:00.000Z",
      })),
    });

    expect(
      listDueVocabularyCards(store.load(), "2026-07-29T08:00:00.000Z").map(
        (item) => item.target,
      ),
    ).toEqual(["due first", "due later today"]);
  });

  it("keeps only the newest 5,000 events and no material text in events", () => {
    const storage = new MemoryStorage();
    const store = createVocabularyWorkspaceStore(storage);
    const materialId = store.addMaterial({
      title: "Private source",
      text: "SECRET-MATERIAL-TEXT that belongs only to the material record.",
      source_type: "paste",
    }).materials[0]!.id;
    const workspace = store.addCards(
      card("linked review target", { material_id: materialId }),
    );
    const cardId = workspace.cards[0]!.id;
    const events = Array.from(
      { length: VOCABULARY_REVIEW_EVENT_LIMIT },
      (_, index) => ({
        id: `review-event-${index}`,
        card_id: cardId,
        outcome: "remembered" as const,
        reviewed_at: new Date(
          Date.parse("2026-01-01T00:00:00.000Z") + index * 1_000,
        ).toISOString(),
        source: { kind: "material" as const, materialId },
        successful_reviews_before: index,
        successful_reviews_after: index + 1,
        next_due_at: "2026-02-01T00:00:00.000Z",
      }),
    );
    store.save({ ...workspace, review_events: events });

    const reviewed = store.reviewCard(
      cardId,
      "again",
      "2026-07-29T08:00:00.000Z",
    );

    expect(reviewed.review_events).toHaveLength(VOCABULARY_REVIEW_EVENT_LIMIT);
    expect(reviewed.review_events.some((event) => event.id === "review-event-0")).toBe(
      false,
    );
    expect(reviewed.review_events.at(-1)).toMatchObject({ outcome: "again" });
    expect(JSON.stringify(reviewed.review_events)).not.toContain(
      "SECRET-MATERIAL-TEXT",
    );
    expect(JSON.stringify(reviewed.review_events)).not.toContain(
      "linked review target",
    );
  });

  it("migrates material and manual sources without deleting or rewriting v1", () => {
    const storage = new MemoryStorage();
    const legacyWorkspaceJson = JSON.stringify({
      schema_version: "vocabulary-workspace.v1",
      baseline: {
        kind: "none",
        study_base_band: 4,
        updated_at: "2026-07-28T00:00:00.000Z",
      },
      materials: [
        {
          id: "material-01",
          title: "Private material",
          text: "Private material text stays in the legacy workspace.",
          source_type: "paste",
          created_at: "2026-07-28T00:00:00.000Z",
          updated_at: "2026-07-28T00:00:00.000Z",
        },
      ],
      cards: [
        {
          id: "card-material",
          material_id: "material-01",
          ...card("linked word"),
          state: "known",
          review_count: 4,
          last_reviewed_at: "2026-07-28T08:00:00.000Z",
          created_at: "2026-07-28T00:00:00.000Z",
          updated_at: "2026-07-28T08:00:00.000Z",
        },
        {
          id: "card-manual",
          material_id: null,
          ...card("manual word"),
          state: "new",
          review_count: 0,
          created_at: "2026-07-28T09:00:00.000Z",
          updated_at: "2026-07-28T09:00:00.000Z",
        },
      ],
      updated_at: "2026-07-28T09:00:00.000Z",
    });
    storage.setItem(
      LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY,
      legacyWorkspaceJson,
    );

    const migrated = createVocabularyWorkspaceStore(storage).load();

    expect(migrated.schema_version).toBe("vocabulary-workspace.v2");
    expect(migrated.cards[0]).toMatchObject({
      successful_reviews: 0,
      due_at: "2026-07-28T08:00:00.000Z",
      source: { kind: "material", materialId: "material-01" },
    });
    expect(migrated.cards[1]).toMatchObject({
      source: { kind: "manual" },
      due_at: "2026-07-28T09:00:00.000Z",
    });
    expect(migrated.review_events).toEqual([]);
    expect(storage.getItem(LEGACY_VOCABULARY_WORKSPACE_STORAGE_KEY)).toBe(
      legacyWorkspaceJson,
    );
    expect(
      JSON.parse(storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY)!),
    ).toEqual(migrated);
  });

  it("deletes one card and cascades cards when a material is deleted", () => {
    const store = createVocabularyWorkspaceStore(new MemoryStorage());
    const materialId = store.addMaterial({
      title: "Source",
      text: "Useful source text.",
      source_type: "paste",
    }).materials[0]!.id;
    let workspace = store.addCards([
      card("linked", { material_id: materialId }),
      card("unlinked"),
    ]);

    workspace = store.deleteCard(workspace.cards[1]!.id);
    expect(workspace.cards.map((item) => item.target)).toEqual(["linked"]);

    workspace = store.addCards(card("unlinked again"));
    workspace = store.deleteMaterial(materialId);
    expect(workspace.materials).toEqual([]);
    expect(workspace.cards.map((item) => item.target)).toEqual([
      "unlinked again",
    ]);
  });

  it.each([
    ["invalid JSON", "{"],
    [
      "old schema",
      JSON.stringify({
        schema_version: "vocabulary-workspace.v0",
        materials: [],
        cards: [],
      }),
    ],
    [
      "unknown sensitive field",
      JSON.stringify({
        schema_version: VOCABULARY_WORKSPACE_SCHEMA_VERSION,
        baseline: {
          kind: "none",
          study_base_band: 4,
          updated_at: "2026-07-28T00:00:00.000Z",
        },
        materials: [],
        cards: [],
        updated_at: "2026-07-28T00:00:00.000Z",
        access_phrase: "must-not-be-read",
      }),
    ],
  ])("falls back to an empty workspace for %s", (_label, serialized) => {
    const storage = new MemoryStorage();
    storage.setItem(VOCABULARY_WORKSPACE_STORAGE_KEY, serialized);

    expect(createVocabularyWorkspaceStore(storage).load()).toMatchObject({
      baseline: { kind: "none", study_base_band: 4 },
      materials: [],
      cards: [],
    });
  });

  it("does not overwrite an unreadable v2 blob from a mutator", () => {
    const storage = new MemoryStorage();
    const serialized = '{"schema_version":"vocabulary-workspace.v2","access_token":"keep-bytes"';
    storage.setItem(VOCABULARY_WORKSPACE_STORAGE_KEY, serialized);
    const store = createVocabularyWorkspaceStore(storage);

    expect(() => store.addCards(card("must not overwrite"))).toThrow(
      VocabularyWorkspaceReadError,
    );
    expect(storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY)).toBe(serialized);
  });

  it("treats an unavailable read as empty and clears only its own key", () => {
    const unavailableStorage = {
      getItem(): string | null {
        throw new DOMException("Storage unavailable", "SecurityError");
      },
      removeItem(): void {},
      setItem(): void {},
    };
    expect(createVocabularyWorkspaceStore(unavailableStorage).load().cards).toEqual(
      [],
    );

    const storage = new MemoryStorage();
    storage.setItem("another-application.session", "keep-me");
    const store = createVocabularyWorkspaceStore(storage);
    store.addCards(card("temporary"));
    const cleared = store.clear();

    expect(storage.getItem(VOCABULARY_WORKSPACE_STORAGE_KEY)).toBeNull();
    expect(storage.getItem("another-application.session")).toBe("keep-me");
    expect(cleared.cards).toEqual([]);
  });
});
