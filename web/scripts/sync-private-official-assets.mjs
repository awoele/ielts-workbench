import { copyFile, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "../..");
const sourceRoot = resolve(
  repoRoot,
  "private-materials/official/ielts-org-academic-samples-2023-v1",
);
const targetRoot = resolve(
  repoRoot,
  "web/public/private-official/ielts-org-academic-samples-2023-v1",
);

async function filesBelow(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) {
        return filesBelow(path);
      }
      return [path];
    }),
  );
  return nested.flat();
}

await rm(targetRoot, { recursive: true, force: true });
await mkdir(targetRoot, { recursive: true });

const copied = [];
for (const sourcePath of await filesBelow(sourceRoot)) {
  const relativePath = relative(sourceRoot, sourcePath).replaceAll("\\", "/");
  if (!/\.(?:pdf|mp3)$/iu.test(relativePath)) {
    continue;
  }
  const targetPath = resolve(targetRoot, relativePath);
  await mkdir(resolve(targetPath, ".."), { recursive: true });
  await copyFile(sourcePath, targetPath);
  const fileStat = await stat(targetPath);
  copied.push({
    path: `/private-official/ielts-org-academic-samples-2023-v1/${relativePath}`,
    bytes: fileStat.size,
  });
}

await writeFile(
  resolve(targetRoot, "manifest.json"),
  `${JSON.stringify(
    {
      schema_version: "private-official-assets.v1",
      pack_id: "ielts-org-academic-samples-2023-v1",
      copied_at: new Date().toISOString(),
      assets: copied,
    },
    null,
    2,
  )}\n`,
  "utf8",
);

console.log(`Copied ${copied.length} private official assets.`);
