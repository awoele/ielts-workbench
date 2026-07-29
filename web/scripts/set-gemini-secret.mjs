import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const webRoot = resolve(import.meta.dirname, "..");
const devVarsPath = resolve(webRoot, ".dev.vars");
const key = process.env.GEMINI_API_KEY?.trim() ?? "";

if (
  key.length < 20 ||
  key.length > 4096 ||
  [...key].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 0x21 || codePoint > 0x7e;
  })
) {
  throw new Error("GEMINI_API_KEY is missing or invalid.");
}

let current = "";
try {
  current = await readFile(devVarsPath, "utf8");
} catch (error) {
  if (error?.code !== "ENOENT") {
    throw error;
  }
}

const retained = current
  .split(/\r?\n/u)
  .filter(
    (line) =>
      !line.startsWith("GEMINI_API_KEY=") &&
      !line.startsWith("OPENAI_API_KEY=") &&
      !line.startsWith("OPENAI_BASE_URL="),
  )
  .join("\n")
  .replace(/\n+$/u, "");

const next = `${retained.length > 0 ? `${retained}\n` : ""}GEMINI_API_KEY=${key}\n`;
await writeFile(devVarsPath, next, { encoding: "utf8", mode: 0o600 });

console.log("Configured the ignored local Gemini secret.");
console.log("The plaintext key was not printed.");
