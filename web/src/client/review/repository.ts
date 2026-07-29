import type {
  EditorialReaderDocument,
} from "../../shared/editorial";
import type {
  VocabularyCard,
  VocabularyCardKind,
  VocabularyWorkspace,
  VocabularyWorkspaceStore,
} from "../vocabulary/workspace";

export type EditorialExpression =
  EditorialReaderDocument["expression_bank"][number];

export interface SaveEditorialExpressionInput {
  readonly document: EditorialReaderDocument;
  readonly expression: EditorialExpression;
}

export interface SaveEditorialExpressionResult {
  readonly status: "duplicate" | "saved";
  readonly card: VocabularyCard;
}

function normalizedTarget(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("en-US");
}

function expressionIdentity(kind: VocabularyCardKind, target: string): string {
  return `${kind}\u0000${normalizedTarget(target)}`;
}

function matchesExpression(
  card: Pick<VocabularyCard, "kind" | "target">,
  expression: EditorialExpression,
): boolean {
  return (
    expressionIdentity(card.kind, card.target) ===
    expressionIdentity(expression.kind, expression.target)
  );
}

function compact(value: string, maxLength: number): string {
  const normalized = value.trim();
  return normalized.length <= maxLength
    ? normalized
    : `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function sourceEntry(
  document: EditorialReaderDocument,
  expression: EditorialExpression,
) {
  for (const section of document.sections) {
    const entry = section.entries.find(
      (candidate) => candidate.id === expression.source_entry_id,
    );
    if (entry !== undefined) return entry;
  }
  throw new Error("Editorial expression source entry is unavailable.");
}

export function savedEditorialExpressionIds(
  workspace: VocabularyWorkspace,
  expressions: readonly EditorialExpression[],
): Set<string> {
  return new Set(
    expressions
      .filter((expression) =>
        workspace.cards.some((card) => matchesExpression(card, expression)),
      )
      .map((expression) => expression.id),
  );
}

export function saveEditorialExpression(
  store: VocabularyWorkspaceStore,
  input: SaveEditorialExpressionInput,
): SaveEditorialExpressionResult {
  const existing = store
    .load()
    .cards.find((card) => matchesExpression(card, input.expression));
  if (existing !== undefined) {
    return { status: "duplicate", card: existing };
  }

  const entry = sourceEntry(input.document, input.expression);
  const workspace = store.addCards({
    material_id: null,
    kind: input.expression.kind,
    target: input.expression.target,
    meaning_zh: input.expression.meaning_zh,
    source_excerpt: input.expression.target,
    example: compact(entry.learning_text_en, 500),
    common_confusion: compact(input.expression.usage_zh, 500),
    recall_prompt: compact(
      `先说出中文含义，再用 ${input.expression.target} 造一个自然的句子。`,
      500,
    ),
    origin: "manual",
    source: {
      kind: "editorial-paragraph",
      articleSlug: input.document.article_slug,
      paragraphId: input.expression.source_entry_id,
      sourceUrl: input.document.source.canonical_url,
    },
  });
  const saved = workspace.cards.find((card) =>
    matchesExpression(card, input.expression),
  );
  if (saved === undefined) {
    throw new Error("Editorial expression was not saved.");
  }
  return { status: "saved", card: saved };
}
