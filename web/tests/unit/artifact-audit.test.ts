import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
  it("declares Gemini as the only server-side AI credential", async () => {
    const [envSource, wrangler, devVarsExample, workerConfig, readme, settings] =
      await Promise.all([
        readFile(resolve(process.cwd(), "src/worker/env.ts"), "utf8"),
        readFile(resolve(process.cwd(), "wrangler.jsonc"), "utf8"),
        readFile(resolve(process.cwd(), ".dev.vars.example"), "utf8"),
        readFile(resolve(process.cwd(), "vitest.worker.config.ts"), "utf8"),
        readFile(resolve(process.cwd(), "../README.md"), "utf8"),
        readFile(
          resolve(process.cwd(), "src/client/pages/FoundationPage.tsx"),
          "utf8",
        ),
      ]);
    const configuration = [
      envSource,
      wrangler,
      devVarsExample,
      workerConfig,
      readme,
      settings,
    ].join("\n");

    expect(envSource).toContain("GEMINI_API_KEY?: string");
    expect(wrangler).toMatch(/"required"\s*:\s*\[[\s\S]*"GEMINI_API_KEY"/u);
    expect(devVarsExample).toContain(
      "GEMINI_API_KEY=replace-with-your-gemini-api-key",
    );
    expect(workerConfig).toContain('GEMINI_API_KEY: ""');
    expect(readme).toContain("Gemini");
    expect(settings).toContain("Gemini");
    expect(configuration).not.toMatch(/\bOPENAI_(?:API_KEY|BASE_URL)\b/u);
  });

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

  it("accepts Vite-emitted WOFF2 fonts under the public asset directory", async () => {
    const artifactRoot = await temporaryArtifactRoot();
    const fontDirectory = join(artifactRoot, "client", "assets");
    await mkdir(fontDirectory, { recursive: true });
    await writeFile(
      join(fontDirectory, "editorial-hash.woff2"),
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

  it("accepts a valid Vite-emitted WebP without scanning binary noise as text", async () => {
    const artifactRoot = await temporaryArtifactRoot();
    const assetDirectory = join(artifactRoot, "client", "assets");
    await mkdir(assetDirectory, { recursive: true });
    await writeFile(
      join(assetDirectory, "study-photo-hash.webp"),
      Buffer.concat([
        Buffer.from("RIFF", "ascii"),
        Buffer.alloc(4),
        Buffer.from("WEBP", "ascii"),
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
        "GEMINI_API_KEY is the name of a server-only binding, not its value.",
        "Gemini API key placeholders such as AQ.short-test-value are not credentials.",
        "Authorization: Bearer test-token is illustrative prose.",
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
          "GEMINI_API_KEY=replace-with-a-real-secret",
          "GOOGLE_SERVICE_ACCOUNT_JSON_B64=eyJwcml2YXRlX2tleSI6ImZpeHR1cmUifQ==",
          `GCS_GATEWAY_SECRET=${"g".repeat(48)}`,
          `"private_key":"-----BEGIN PRIVATE KEY-----\\n${"p".repeat(64)}\\n-----END PRIVATE KEY-----"`,
          `ya29.${"d".repeat(48)}`,
          `x-goog-api-key: AQ.${"a".repeat(48)}`,
          `Authorization: Bearer ${"b".repeat(48)}`,
          `X-Ielts-Gcs-Gateway-Key: ${"g".repeat(48)}`,
          `AIza${"c".repeat(35)}`,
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
    expect(result.stderr).toContain("GEMINI_API_KEY assignment");
    expect(result.stderr).toContain("GOOGLE_SERVICE_ACCOUNT_JSON_B64 assignment");
    expect(result.stderr).toContain("GCS_GATEWAY_SECRET assignment");
    expect(result.stderr).toContain("Google service-account private key");
    expect(result.stderr).toContain("Google OAuth token");
    expect(result.stderr).toContain("Gemini-style secret value");
    expect(result.stderr).toContain("authorization credential value");
    expect(result.stderr).toContain("GCS gateway credential value");
    expect(result.stderr).toContain("AUTH_ACCESS_VERIFIER");
    expect(result.stderr).toContain("PDF magic");
    expect(result.stderr).toContain("MP3 magic");
    expect(result.stderr).toContain("exceeds 5 MiB");
    expect(result.stderr).toContain("unreviewed IELTS URL");
  });
});
