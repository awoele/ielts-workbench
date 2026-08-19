import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const indexMarkup = await readFile(resolve(projectRoot, "index.html"), "utf8");
const stylesheet = await readFile(resolve(projectRoot, "src", "styles.css"), "utf8");
const assetNames = await readdir(resolve(projectRoot, "src", "assets"));

const failures = [];
const forbiddenRuntimeMarkers = [
  "<script",
  "localStorage",
  "sessionStorage",
  "fetch(",
  "/api/",
  "owner-",
];

for (const marker of forbiddenRuntimeMarkers) {
  if (indexMarkup.includes(marker) || stylesheet.includes(marker)) {
    failures.push(`static page contains ${marker}`);
  }
}

const unexpectedAssets = assetNames.filter(
  (name) => !/^unsplash-[a-z0-9-]+\.webp$/u.test(name),
);
if (unexpectedAssets.length > 0) {
  failures.push(`unexpected assets: ${unexpectedAssets.join(", ")}`);
}
if (assetNames.length !== 4) {
  failures.push(`expected 4 approved Unsplash assets, found ${assetNames.length}`);
}

if (failures.length > 0) {
  throw new Error(`Static source audit failed:\n${failures.join("\n")}`);
}

console.log("Static source audit passed: no client runtime, storage, API calls, or personal photos.");
