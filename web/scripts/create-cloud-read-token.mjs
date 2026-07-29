import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const devVarsPath = path.join(webRoot, ".dev.vars");
const localDirectory = path.join(webRoot, ".local");
const tokenPath = path.join(localDirectory, "cloud-read-token.txt");
const verifierName = "IELTS_CLOUD_READ_TOKEN_HASH";

async function readOptional(filePath) {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

function replaceVariable(contents, name, value) {
  const line = `${name}=${value}`;
  const expression = new RegExp(`^${name}=.*$`, "mu");
  if (expression.test(contents)) {
    return contents.replace(expression, line);
  }
  const separator = contents.length === 0 || contents.endsWith("\n") ? "" : "\n";
  return `${contents}${separator}${line}\n`;
}

await mkdir(localDirectory, { recursive: true });

const token = randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(token, "utf8").digest("hex");
const devVars = replaceVariable(
  await readOptional(devVarsPath),
  verifierName,
  digest,
);

await writeFile(devVarsPath, devVars, "utf8");
await writeFile(tokenPath, `${token}\n`, "utf8");

console.log("Created the ignored cloud-read token and local verifier.");
console.log("The plaintext token was not printed.");
