import { describe, expect, it } from "vitest";

import {
  createVocabularyWorkspaceStore,
  estimateStudyBase,
  VOCABULARY_CARD_LIMIT,
  VOCABULARY_MATERIAL_LIMIT,
  VOCABULARY_MATERIAL_TEXT_LIMIT,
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

  it("updates review state, timestamp, and review count", () => {
    const store = createVocabularyWorkspaceStore(new MemoryStorage());
    const cardId = store.addCards(card("paraphrase")).cards[0]!.id;

    const learning = store.reviewCard(cardId, "learning").cards[0]!;
    const known = store.reviewCard(cardId, "known").cards[0]!;

    expect(learning).toMatchObject({ state: "learning", review_count: 1 });
    expect(learning.last_reviewed_at).toMatch(/Z$/u);
    expect(known).toMatchObject({ state: "known", review_count: 2 });
    expect(() => store.reviewCard("missing-card", "known")).toThrow(
      /card not found/iu,
    );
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
