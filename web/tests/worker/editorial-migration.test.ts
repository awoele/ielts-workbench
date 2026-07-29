import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

interface EditorialMigrationEnv {
  DB: D1Database;
}

const testEnv = env as unknown as EditorialMigrationEnv;

describe("editorial D1 migration", () => {
  it("installs every owner-scoped editorial table", async () => {
    const tables = await testEnv.DB.prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name LIKE 'editorial_%'
       ORDER BY name`,
    ).all<{ name: string }>();

    expect(tables.results.map((row) => row.name)).toEqual([
      "editorial_articles",
      "editorial_assets",
      "editorial_documents",
      "editorial_generations",
      "editorial_search_results",
    ]);
  });

  it("creates owner, status, and recency indexes", async () => {
    const indexes = await testEnv.DB.prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'index' AND name LIKE 'idx_editorial_%'
       ORDER BY name`,
    ).all<{ name: string }>();

    expect(indexes.results.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "idx_editorial_articles_owner_recent",
        "idx_editorial_articles_owner_status",
        "idx_editorial_assets_owner_article",
        "idx_editorial_documents_owner_article",
        "idx_editorial_generations_owner_recent",
        "idx_editorial_generations_owner_status",
        "idx_editorial_search_results_owner_recent",
      ]),
    );
  });

  it("enforces composite ownership and foreign keys", async () => {
    const articleSql = await testEnv.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'editorial_articles'",
    ).first<{ sql: string }>();
    const documentSql = await testEnv.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'editorial_documents'",
    ).first<{ sql: string }>();

    expect(articleSql?.sql).toContain("PRIMARY KEY (owner_id, slug)");
    expect(articleSql?.sql).toContain("UNIQUE (owner_id, canonical_url_hash)");
    expect(articleSql?.sql).toContain("canonical_url_hash");
    expect(documentSql?.sql).toContain(
      "FOREIGN KEY (owner_id, article_slug)",
    );
    expect(documentSql?.sql).toContain(
      "REFERENCES editorial_articles(owner_id, slug)",
    );

    const searchSql = await testEnv.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'editorial_search_results'",
    ).first<{ sql: string }>();
    expect(searchSql?.sql).toContain("expires_at");
  });
});
