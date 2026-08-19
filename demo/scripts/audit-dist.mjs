import { readFile, readdir } from "node:fs/promises";
import { basename, extname, relative, resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const distRoot = resolve(projectRoot, "dist");
const forbidden = [
  "AUTH_ACCESS_VERIFIER",
  "GEMINI_API_KEY",
  "GCS_GATEWAY_SECRET",
  "IELTS_CLOUD_READ_TOKEN_HASH",
  "access-phrase.txt",
  "private-materials",
  "ielts.awoelexuan.com",
];
const readableExtensions = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".map",
  ".txt",
  ".webmanifest",
]);
const photoExtensions = new Set([".avif", ".jpeg", ".jpg", ".webp"]);

async function filesBelow(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? filesBelow(path) : [path];
    }),
  );
  return nested.flat();
}

const files = await filesBelow(distRoot);
const failures = [];
for (const file of files) {
  const extension = extname(file).toLowerCase();
  if (photoExtensions.has(extension) && !basename(file).startsWith("unsplash-")) {
    failures.push(`${relative(distRoot, file)} is not an approved Unsplash asset`);
  }
  if (!readableExtensions.has(extension)) continue;
  const text = await readFile(file, "utf8");
  for (const marker of forbidden) {
    if (text.includes(marker)) {
      failures.push(`${relative(distRoot, file)} contains ${marker}`);
    }
  }
}

if (failures.length > 0) {
  throw new Error(`Demo artifact audit failed:\n${failures.join("\n")}`);
}

console.log(
  `Audited ${files.length} public demo artifacts: only approved Unsplash photography and no private data markers found.`,
);
