import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";

import { MAX_ARTIFACT_BYTES } from "../../scripts/audit-dist.mjs";

const auditScript = resolve(process.cwd(), "scripts/audit-dist.mjs");
const temporaryDirectories: string[] = [];

async function temporaryArtifactRoot(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "ielts-artifact-audit-"));
  temporaryDirectories.push(directory);
  return directory;
}

function runAudit(directory: string) {
  return spawnSync(
    process.execPath,
    [auditScript, "--dist-root", directory],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      timeout: 30_000,
    },
  );
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("public artifact privacy audit", () => {
  it("accepts an opaque WOFF2 font under the public font directory", async () => {
    const artifactRoot = await temporaryArtifactRoot();
    const fontDirectory = join(artifactRoot, "client", "fonts");
    await mkdir(fontDirectory, { recursive: true });
    await writeFile(
      join(fontDirectory, "editorial.woff2"),
      Buffer.concat([
        Buffer.from("wOF2", "ascii"),
        Buffer.from(String.raw`C:\binary-noise-is-not-text`, "utf8"),
      ]),
    );

    const result = runAudit(artifactRoot);

    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Public artifact audit passed");
  });

  it("accepts a safe extensionless artifact", async () => {
    const artifactRoot = await temporaryArtifactRoot();
    await writeFile(
      join(artifactRoot, "NOTICE"),
      [
        "Synthetic public shell.",
        "https://ielts.org/cdn/ielts-sample-tests/ielts-listening-sample-tasks-2023.pdf",
      ].join("\n"),
    );

    const result = runAudit(artifactRoot);

    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Public artifact audit passed");
  });

  it("rejects every protected boundary from extensionless and disguised files", async () => {
    const artifactRoot = await temporaryArtifactRoot();
    const privateDirectory = join(artifactRoot, "private-materials");
    await mkdir(privateDirectory, { recursive: true });
    await Promise.all([
      writeFile(
        join(privateDirectory, "leak"),
        [
          "data/generated/source-index.json",
          "data/history/attempts.v1.jsonl",
          String.raw`C:\Users\learner\private.pdf`,
          "OPENAI_API_KEY=not-a-real-key",
          "AUTH_ACCESS_VERIFIER=not-a-real-verifier",
          "https://ielts.org/cdn/not-reviewed.pdf",
          String.raw`https:\/\/ielts.org\/cdn\/also-not-reviewed.mp3`,
        ].join("\n"),
      ),
      writeFile(join(artifactRoot, ".dev.vars"), "SECRET=fixture\n"),
      writeFile(join(artifactRoot, ".env.production"), "PUBLIC=fixture\n"),
      writeFile(join(artifactRoot, "official-pdf"), "%PDF-1.7\nfixture"),
      writeFile(
        join(artifactRoot, "official-mp3"),
        Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]),
      ),
      writeFile(
        join(artifactRoot, "oversized"),
        Buffer.alloc(MAX_ARTIFACT_BYTES + 1, 0x61),
      ),
    ]);

    const result = runAudit(artifactRoot);

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("private-materials");
    expect(result.stderr).toContain("data/generated");
    expect(result.stderr).toContain("data/history");
    expect(result.stderr).toContain("local variable file");
    expect(result.stderr).toContain("Windows drive path");
    expect(result.stderr).toContain("OPENAI_API_KEY");
    expect(result.stderr).toContain("AUTH_ACCESS_VERIFIER");
    expect(result.stderr).toContain("PDF magic");
    expect(result.stderr).toContain("MP3 magic");
    expect(result.stderr).toContain("exceeds 5 MiB");
    expect(result.stderr).toContain("unreviewed IELTS URL");
  });
});
