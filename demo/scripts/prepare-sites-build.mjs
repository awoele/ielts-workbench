import { copyFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const workerBundle = resolve(
  projectRoot,
  "dist/ielts_workbench_demo/index.js",
);
const serverDirectory = resolve(projectRoot, "dist/server");

await mkdir(serverDirectory, { recursive: true });
await copyFile(workerBundle, resolve(serverDirectory, "index.js"));

console.log("Prepared the static demo Worker bundle for Sites.");

