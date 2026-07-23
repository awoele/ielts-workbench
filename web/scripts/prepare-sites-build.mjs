import { cp, copyFile, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const workerBundle = resolve(
  webRoot,
  "dist/ielts_workbench/index.js",
);
const sitesServerDirectory = resolve(webRoot, "dist/server");
const sitesServerBundle = resolve(sitesServerDirectory, "index.js");
const migrationsDirectory = resolve(webRoot, "migrations");
const sitesMigrationsDirectory = resolve(webRoot, "drizzle");

await mkdir(sitesServerDirectory, { recursive: true });
await copyFile(workerBundle, sitesServerBundle);
await rm(sitesMigrationsDirectory, { recursive: true, force: true });
await cp(migrationsDirectory, sitesMigrationsDirectory, { recursive: true });

console.log("Prepared the Worker bundle and D1 migrations for Sites.");
