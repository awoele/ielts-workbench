import { readFile, rm, unlink, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const distRoot = resolve(webRoot, "dist");
const workerDist = resolve(distRoot, "ielts_workbench");
const sitesServer = resolve(distRoot, "server");
const clientPrivateOfficial = resolve(distRoot, "client/private-official");
const generatedDevVars = resolve(workerDist, ".dev.vars");
const generatedWrangler = resolve(workerDist, "wrangler.json");

function assertInsideDist(path) {
  const location = relative(distRoot, path);
  if (location.startsWith("..") || resolve(distRoot, location) !== path) {
    throw new Error(`Refusing to modify a path outside the build: ${path}`);
  }
}

assertInsideDist(generatedDevVars);
assertInsideDist(generatedWrangler);
assertInsideDist(sitesServer);
assertInsideDist(clientPrivateOfficial);

// The Cloudflare Vite plugin intentionally emits local variables for
// `vite preview`. A release build must never retain that convenience copy.
await unlink(generatedDevVars).catch((error) => {
  if (error?.code !== "ENOENT") {
    throw error;
  }
});

// Local official sample PDFs/MP3s may be copied into `web/public` for dev
// preview, but must never ship with a public release artifact.
await rm(clientPrivateOfficial, { recursive: true, force: true });

// A previous Sites build may leave an audited copy of the Worker bundle behind.
// Recreate it only after the canonical Vite artifacts pass the release audit.
await rm(sitesServer, { recursive: true, force: true });

const generatedConfig = JSON.parse(await readFile(generatedWrangler, "utf8"));
delete generatedConfig.configPath;
delete generatedConfig.userConfigPath;
// Secrets belong to Worker bindings, never plaintext `vars`. Remove accidental
// plaintext configuration before the audited artifact can be packaged.
if (generatedConfig.vars && typeof generatedConfig.vars === "object") {
  delete generatedConfig.vars.GEMINI_API_KEY;
  delete generatedConfig.vars.GCS_GATEWAY_SECRET;
  delete generatedConfig.vars.GOOGLE_SERVICE_ACCOUNT_JSON_B64;
  delete generatedConfig.vars.OPENAI_API_KEY;
  delete generatedConfig.vars.OPENAI_BASE_URL;
}
await writeFile(
  generatedWrangler,
  `${JSON.stringify(generatedConfig)}\n`,
  "utf8",
);

console.log("Removed local secrets and machine-specific paths from the build.");
