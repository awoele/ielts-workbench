export const GOOGLE_OAUTH_TOKEN_ENDPOINT =
  "https://oauth2.googleapis.com/token";
export const GOOGLE_CLOUD_SCOPE =
  "https://www.googleapis.com/auth/cloud-platform";
export const GOOGLE_OAUTH_REQUEST_TIMEOUT_MS = 10_000;

export type GoogleOAuthFailureKind =
  | "not_configured"
  | "invalid_configuration"
  | "timeout"
  | "provider_error"
  | "invalid_response";

export class GoogleOAuthError extends Error {
  readonly kind: GoogleOAuthFailureKind;
  readonly status: 502 | 503 | 504;

  constructor(
    kind: GoogleOAuthFailureKind,
    status: 502 | 503 | 504,
    message: string,
  ) {
    super(message);
    this.name = "GoogleOAuthError";
    this.kind = kind;
    this.status = status;
  }
}

interface ServiceAccountCredential {
  clientEmail: string;
  privateKey: string;
  privateKeyId?: string;
}

interface OAuthTokenResponse {
  access_token?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
}

interface CachedAccessToken {
  credentialFingerprint: string;
  accessToken: string;
  expiresAt: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

export function resetGoogleAccessTokenCacheForTests(): void {
  cachedAccessToken = null;
}

function invalidConfiguration(): GoogleOAuthError {
  return new GoogleOAuthError(
    "invalid_configuration",
    503,
    "Google OAuth configuration is invalid.",
  );
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  let decoded: string;
  try {
    decoded = atob(value);
  } catch {
    throw invalidConfiguration();
  }
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

function parseCredential(encoded: string): ServiceAccountCredential {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(decodeBase64(encoded)));
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      throw error;
    }
    throw invalidConfiguration();
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw invalidConfiguration();
  }

  const clientEmail = Reflect.get(raw, "client_email");
  const privateKey = Reflect.get(raw, "private_key");
  const privateKeyId = Reflect.get(raw, "private_key_id");
  const tokenUri = Reflect.get(raw, "token_uri");
  if (
    typeof clientEmail !== "string" ||
    clientEmail.length > 320 ||
    !/^[^\s@]+@[^\s@]+$/u.test(clientEmail) ||
    typeof privateKey !== "string" ||
    privateKey.length > 16_384 ||
    !privateKey.includes("-----BEGIN PRIVATE KEY-----") ||
    !privateKey.includes("-----END PRIVATE KEY-----") ||
    (privateKeyId !== undefined &&
      (typeof privateKeyId !== "string" || privateKeyId.length > 256)) ||
    (tokenUri !== undefined && tokenUri !== GOOGLE_OAUTH_TOKEN_ENDPOINT)
  ) {
    throw invalidConfiguration();
  }

  return {
    clientEmail,
    privateKey,
    ...(typeof privateKeyId === "string" && privateKeyId.length > 0
      ? { privateKeyId }
      : {}),
  };
}

function base64Url(bytes: Uint8Array<ArrayBufferLike>): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/gu, "");
}

function encodeJson(value: Record<string, unknown>): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function privateKeyBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s+/gu, "");
  if (body.length === 0) {
    throw invalidConfiguration();
  }
  return decodeBase64(body);
}

async function credentialFingerprint(encoded: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(encoded),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function signedAssertion(
  credential: ServiceAccountCredential,
  now: number,
): Promise<string> {
  const issuedAt = Math.floor(now / 1_000);
  const header = encodeJson({
    alg: "RS256",
    typ: "JWT",
    ...(credential.privateKeyId === undefined
      ? {}
      : { kid: credential.privateKeyId }),
  });
  const claims = encodeJson({
    iss: credential.clientEmail,
    scope: GOOGLE_CLOUD_SCOPE,
    aud: GOOGLE_OAUTH_TOKEN_ENDPOINT,
    iat: issuedAt,
    exp: issuedAt + 3_600,
  });

  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "pkcs8",
      privateKeyBytes(credential.privateKey),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      throw error;
    }
    throw invalidConfiguration();
  }

  let signature: ArrayBuffer;
  try {
    signature = await crypto.subtle.sign(
      { name: "RSASSA-PKCS1-v1_5" },
      key,
      new TextEncoder().encode(`${header}.${claims}`),
    );
  } catch {
    throw invalidConfiguration();
  }
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

function isTimeoutError(error: unknown): boolean {
  if (error === null || typeof error !== "object") {
    return false;
  }
  const name = Reflect.get(error, "name");
  return name === "TimeoutError" || name === "AbortError";
}

export async function getGoogleAccessToken(env: {
  GOOGLE_SERVICE_ACCOUNT_JSON_B64?: string;
}): Promise<string> {
  const encoded = env.GOOGLE_SERVICE_ACCOUNT_JSON_B64;
  if (encoded === undefined || encoded.trim().length === 0) {
    throw new GoogleOAuthError(
      "not_configured",
      503,
      "Google OAuth is not configured.",
    );
  }

  const fingerprint = await credentialFingerprint(encoded);
  const now = Date.now();
  if (
    cachedAccessToken !== null &&
    cachedAccessToken.credentialFingerprint === fingerprint &&
    now < cachedAccessToken.expiresAt - 60_000
  ) {
    return cachedAccessToken.accessToken;
  }

  const credential = parseCredential(encoded);
  const assertion = await signedAssertion(credential, now);
  let response: Response;
  try {
    response = await fetch(GOOGLE_OAUTH_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      signal: AbortSignal.timeout(GOOGLE_OAUTH_REQUEST_TIMEOUT_MS),
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new GoogleOAuthError(
        "timeout",
        504,
        "Google OAuth timed out.",
      );
    }
    throw new GoogleOAuthError(
      "provider_error",
      502,
      "Google OAuth is temporarily unavailable.",
    );
  }

  if (!response.ok) {
    throw new GoogleOAuthError(
      "provider_error",
      502,
      "Google OAuth is temporarily unavailable.",
    );
  }

  let body: OAuthTokenResponse;
  try {
    body = (await response.json()) as OAuthTokenResponse;
  } catch {
    throw new GoogleOAuthError(
      "invalid_response",
      502,
      "Google OAuth returned an invalid response.",
    );
  }

  if (
    typeof body.access_token !== "string" ||
    body.access_token.length === 0 ||
    body.access_token.length > 8_192 ||
    body.token_type !== "Bearer" ||
    typeof body.expires_in !== "number" ||
    !Number.isFinite(body.expires_in) ||
    body.expires_in <= 0 ||
    body.expires_in > 86_400
  ) {
    throw new GoogleOAuthError(
      "invalid_response",
      502,
      "Google OAuth returned an invalid response.",
    );
  }

  cachedAccessToken = {
    credentialFingerprint: fingerprint,
    accessToken: body.access_token,
    expiresAt: now + body.expires_in * 1_000,
  };
  return body.access_token;
}
