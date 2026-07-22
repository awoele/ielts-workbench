import { Hono } from "hono";

import {
  CatalogSkillSchema,
  CatalogSourceClassSchema,
  type CatalogResponse,
} from "../../shared/catalog";
import type { ErrorResponse } from "../../shared/contracts";
import { loadPublicCatalog } from "../catalog/public-catalog";
import type { Env } from "../env";

const cacheControl = "public, max-age=300, stale-while-revalidate=86400";
const allowedQueryKeys = new Set(["skill", "source"]);

export const catalogRoutes = new Hono<{ Bindings: Env }>();

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

catalogRoutes.get("/", async (context) => {
  const url = new URL(context.req.url);
  const hasUnknownQuery = [...url.searchParams.keys()].some(
    (key) => !allowedQueryKeys.has(key),
  );
  const skillValues = url.searchParams.getAll("skill");
  const sourceValues = url.searchParams.getAll("source");
  const skillResult = CatalogSkillSchema.safeParse(skillValues[0]);
  const sourceResult = CatalogSourceClassSchema.safeParse(sourceValues[0]);
  const skillIsValid = skillValues.length === 0 || skillResult.success;
  const sourceIsValid = sourceValues.length === 0 || sourceResult.success;

  if (
    hasUnknownQuery ||
    skillValues.length > 1 ||
    sourceValues.length > 1 ||
    !skillIsValid ||
    !sourceIsValid
  ) {
    const error: ErrorResponse = {
      error: {
        code: "invalid_query",
        message: "Catalog filters are invalid.",
      },
    };
    return context.json(error, 400, { "Cache-Control": "no-store" });
  }

  const catalog = loadPublicCatalog();
  const response: CatalogResponse = {
    schema_version: "catalog.v1",
    items: catalog.items.filter(
      (item) =>
        (skillValues.length === 0 || item.skill === skillResult.data) &&
        (sourceValues.length === 0 ||
          item.source_class === sourceResult.data),
    ),
  };
  const serialized = JSON.stringify(response);
  const etag = `"${await sha256Hex(serialized)}"`;
  const ifNoneMatch = context.req.header("If-None-Match");
  const matches =
    ifNoneMatch === "*" ||
    ifNoneMatch
      ?.split(",")
      .map((candidate) => candidate.trim())
      .includes(etag);

  if (matches) {
    return context.body(null, 304, {
      "Cache-Control": cacheControl,
      ETag: etag,
    });
  }

  return context.body(serialized, 200, {
    "Cache-Control": cacheControl,
    "Content-Type": "application/json; charset=UTF-8",
    ETag: etag,
  });
});
