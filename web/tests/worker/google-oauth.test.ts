import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GOOGLE_CLOUD_SCOPE,
  GOOGLE_OAUTH_TOKEN_ENDPOINT,
  GoogleOAuthError,
  getGoogleAccessToken,
  resetGoogleAccessTokenCacheForTests,
} from "../../src/worker/google/oauth";

interface TestCredential {
  encoded: string;
  publicKey: CryptoKey;
}

function base64UrlBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/gu, "+").replace(/_/gu, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) =>
    character.charCodeAt(0),
  );
}

function decodeJwtPart(value: string): Record<string, unknown> {
  return JSON.parse(
    new TextDecoder().decode(base64UrlBytes(value)),
  ) as Record<string, unknown>;
}

function pemFromPkcs8(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const body = btoa(binary).match(/.{1,64}/gu)?.join("\n") ?? "";
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
}

async function createTestCredential(): Promise<TestCredential> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const privateKey = pemFromPkcs8(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  return {
    encoded: btoa(
      JSON.stringify({
        client_email: "editorial-search@test-project.iam.gserviceaccount.com",
        private_key: privateKey,
        private_key_id: "test-key-id",
        token_uri: GOOGLE_OAUTH_TOKEN_ENDPOINT,
      }),
    ),
    publicKey: pair.publicKey,
  };
}

function tokenResponse(
  accessToken = "test-oauth-access-token",
  expiresIn = 3_600,
): Response {
  return new Response(
    JSON.stringify({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: expiresIn,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

let credential: TestCredential;

beforeEach(async () => {
  credential = await createTestCredential();
  resetGoogleAccessTokenCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetGoogleAccessTokenCacheForTests();
});

describe("Google service-account OAuth", () => {
  it("creates and signs the required one-hour RS256 JWT assertion", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-29T08:00:00.000Z"));
    const fetchMock = vi.fn().mockResolvedValue(tokenResponse());
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getGoogleAccessToken({
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: credential.encoded,
      }),
    ).resolves.toBe("test-oauth-access-token");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(GOOGLE_OAUTH_TOKEN_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Content-Type")).toContain(
      "application/x-www-form-urlencoded",
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = new URLSearchParams(String(init.body));
    expect(body.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer",
    );
    const assertion = body.get("assertion") ?? "";
    const [encodedHeader, encodedClaims, encodedSignature] = assertion.split(".");
    expect(decodeJwtPart(encodedHeader)).toEqual({
      alg: "RS256",
      typ: "JWT",
      kid: "test-key-id",
    });
    expect(decodeJwtPart(encodedClaims)).toEqual({
      iss: "editorial-search@test-project.iam.gserviceaccount.com",
      scope: GOOGLE_CLOUD_SCOPE,
      aud: GOOGLE_OAUTH_TOKEN_ENDPOINT,
      iat: 1_785_312_000,
      exp: 1_785_315_600,
    });
    expect(
      await crypto.subtle.verify(
        { name: "RSASSA-PKCS1-v1_5" },
        credential.publicKey,
        base64UrlBytes(encodedSignature),
        new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`),
      ),
    ).toBe(true);
  });

  it("reuses the access token while it is safely before expiry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(tokenResponse("cached-token"));
    vi.stubGlobal("fetch", fetchMock);
    const env = { GOOGLE_SERVICE_ACCOUNT_JSON_B64: credential.encoded };

    await expect(getGoogleAccessToken(env)).resolves.toBe("cached-token");
    await expect(getGoogleAccessToken(env)).resolves.toBe("cached-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a stable missing-configuration error", async () => {
    await expect(getGoogleAccessToken({})).rejects.toMatchObject({
      name: "GoogleOAuthError",
      kind: "not_configured",
      status: 503,
      message: "Google OAuth is not configured.",
    });
  });

  it("redacts OAuth provider failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description: "private provider trace and key identifier",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    try {
      await getGoogleAccessToken({
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: credential.encoded,
      });
      throw new Error("Expected OAuth failure.");
    } catch (error) {
      expect(error).toBeInstanceOf(GoogleOAuthError);
      expect(error).toMatchObject({
        kind: "provider_error",
        status: 502,
        message: "Google OAuth is temporarily unavailable.",
      });
      expect((error as Error).message).not.toContain("private provider");
    }
  });

  it("maps a bounded OAuth timeout without transport details", async () => {
    const timeout = new Error("private network detail");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(
      getGoogleAccessToken({
        GOOGLE_SERVICE_ACCOUNT_JSON_B64: credential.encoded,
      }),
    ).rejects.toMatchObject({
      kind: "timeout",
      status: 504,
      message: "Google OAuth timed out.",
    });
  });
});
