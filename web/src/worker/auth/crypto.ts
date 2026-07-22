const SHA256_BYTES = 32;
const SHA256_HEX_LENGTH = SHA256_BYTES * 2;

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";

  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }

  return hex;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function decodeSha256Hex(value: string): {
  bytes: Uint8Array;
  valid: boolean;
} {
  const bytes = new Uint8Array(SHA256_BYTES);
  let invalid = value.length === SHA256_HEX_LENGTH ? 0 : 1;

  // Always inspect 32 byte positions. A malformed verifier is represented by
  // zero bytes and rejected only after the fixed-length comparison runs.
  for (let index = 0; index < SHA256_BYTES; index += 1) {
    const pair = value.slice(index * 2, index * 2 + 2);
    const pairIsHex = /^[0-9a-fA-F]{2}$/u.test(pair);
    bytes[index] = pairIsHex ? Number.parseInt(pair, 16) : 0;
    invalid |= pairIsHex ? 0 : 1;
  }

  return { bytes, valid: invalid === 0 };
}

export async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
  return new Uint8Array(digest);
}

export async function sha256Hex(value: string): Promise<string> {
  return bytesToHex(await sha256Bytes(value));
}

/**
 * Compares exactly 32 positions and never exits the loop early. Length
 * mismatches are folded into the accumulated difference.
 */
export function constantTimeEqual32(
  left: Uint8Array,
  right: Uint8Array,
): boolean {
  let difference = (left.length ^ SHA256_BYTES) | (right.length ^ SHA256_BYTES);

  for (let index = 0; index < SHA256_BYTES; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }

  return difference === 0;
}

export async function verifyAccessPhrase(
  submittedPhrase: string,
  expectedVerifierHex: string,
): Promise<boolean> {
  const submittedDigest = await sha256Bytes(submittedPhrase);
  const expected = decodeSha256Hex(expectedVerifierHex);
  const digestsMatch = constantTimeEqual32(submittedDigest, expected.bytes);

  return expected.valid && digestsMatch;
}

export function createSessionToken(): string {
  const randomBytes = crypto.getRandomValues(new Uint8Array(SHA256_BYTES));
  return bytesToBase64Url(randomBytes);
}

export async function hashSessionToken(token: string): Promise<string> {
  return sha256Hex(token);
}
