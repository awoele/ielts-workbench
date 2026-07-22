import { createHash, randomBytes } from "node:crypto";
import {
  appendFile,
  mkdir,
  readFile,
  unlink,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const devVarsPath = path.join(webRoot, ".dev.vars");
const localDirectory = path.join(webRoot, ".local");
const phrasePath = path.join(localDirectory, "access-phrase.txt");
const verifierName = "AUTH_ACCESS_VERIFIER";

async function readOptional(filePath) {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

const existingPhrase = await readOptional(phrasePath);

if (existingPhrase !== null) {
  throw new Error(
    `Refusing to overwrite the existing access phrase at ${phrasePath}.`,
  );
}

const existingDevVars = await readOptional(devVarsPath);
const verifierPattern = new RegExp(
  `^(?!\\s*#)\\s*${verifierName}\\s*=`,
  "mu",
);

if (existingDevVars !== null && verifierPattern.test(existingDevVars)) {
  throw new Error(
    `Refusing to overwrite ${verifierName} in ${devVarsPath}.`,
  );
}

const phrase = randomBytes(24).toString("base64url");
const verifier = createHash("sha256").update(phrase, "utf8").digest("hex");
const verifierLine = `${verifierName}=${verifier}\n`;

await mkdir(localDirectory, { recursive: true });
await writeFile(phrasePath, `${phrase}\n`, {
  encoding: "utf8",
  flag: "wx",
  mode: 0o600,
});

try {
  if (existingDevVars === null) {
    await writeFile(devVarsPath, verifierLine, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
  } else {
    const prefix = existingDevVars.length > 0 && !existingDevVars.endsWith("\n")
      ? "\n"
      : "";
    await appendFile(devVarsPath, `${prefix}${verifierLine}`, "utf8");
  }
} catch (error) {
  // This process created the phrase file, so rolling back this one file is safe
  // and avoids leaving a credential without a matching verifier.
  await unlink(phrasePath).catch(() => undefined);
  throw error;
}

console.warn(
  `WARNING: ${phrasePath} is the only local copy of the access phrase. ` +
    "Store it securely; this command will not print or overwrite it.",
);
console.log(`Wrote the SHA-256 verifier to ${devVarsPath}.`);
