import { afterEach, describe, expect, it, vi } from "vitest";

const oauth = vi.hoisted(() => ({
  getGoogleAccessToken: vi.fn<() => Promise<string>>(),
}));

vi.mock("../../src/worker/google/oauth", async (importOriginal) => {
  const original = await importOriginal<
    typeof import("../../src/worker/google/oauth")
  >();
  return { ...original, getGoogleAccessToken: oauth.getGoogleAccessToken };
});

import {
  deletePrivateObject,
  editorialObjectKey,
  GcsStorageError,
  getPrivateObject,
  putPrivateObject,
} from "../../src/worker/storage/gcs";

const env = {
  GOOGLE_SERVICE_ACCOUNT_JSON_B64: "test-only-credential",
  GCS_BUCKET_NAME: "ielts-workbench-private-test",
};

afterEach(() => {
  vi.unstubAllGlobals();
  oauth.getGoogleAccessToken.mockReset();
});

describe("private GCS editorial storage", () => {
  it("builds deterministic owner-scoped keys and rejects traversal", () => {
    expect(editorialObjectKey("primary", "quiet-cities")).toBe(
      "editorial/primary/quiet-cities/reader.v1.json",
    );
    expect(
      editorialObjectKey("primary", "quiet-cities", "images/hero.webp"),
    ).toBe("editorial/primary/quiet-cities/images/hero.webp");
    expect(() =>
      editorialObjectKey("../other", "quiet-cities"),
    ).toThrow(GcsStorageError);
    expect(() =>
      editorialObjectKey("primary", "quiet-cities", "../private.json"),
    ).toThrow(GcsStorageError);
  });

  it("uploads private JSON with OAuth and an encoded object name", async () => {
    oauth.getGoogleAccessToken.mockResolvedValue("oauth-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");

    const stored = await putPrivateObject(env, {
      objectKey,
      contentType: "application/json",
      body: '{"schema_version":"editorial-reader.v1"}',
    });

    expect(stored).toMatchObject({
      objectKey,
      contentType: "application/json",
      byteSize: 40,
    });
    expect(stored.sha256).toMatch(/^[a-f0-9]{64}$/u);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("upload/storage/v1/b/ielts-workbench-private-test/o?");
    expect(new URL(url).searchParams.get("name")).toBe(objectKey);
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer oauth-token",
    );
    expect(new Headers(init.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("downloads owned content without exposing credentials", async () => {
    oauth.getGoogleAccessToken.mockResolvedValue("private-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ETag: '"object-etag"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");

    const stored = await getPrivateObject(env, objectKey);

    expect(new TextDecoder().decode(stored.body)).toBe('{"ok":true}');
    expect(stored).toMatchObject({
      objectKey,
      contentType: "application/json",
      byteSize: 11,
      etag: '"object-etag"',
    });
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(encodeURIComponent(objectKey));
    expect(JSON.stringify(stored)).not.toContain("private-token");
  });

  it("treats deletion as idempotent and maps not-found reads safely", async () => {
    oauth.getGoogleAccessToken.mockResolvedValue("private-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");

    await expect(deletePrivateObject(env, objectKey)).resolves.toBeUndefined();
    await expect(getPrivateObject(env, objectKey)).rejects.toMatchObject({
      kind: "not_found",
      status: 404,
      message: "Editorial content was not found.",
    });
  });

  it("fails closed for missing bucket and unsupported content types", async () => {
    await expect(
      putPrivateObject(
        { GOOGLE_SERVICE_ACCOUNT_JSON_B64: "configured" },
        {
          objectKey: editorialObjectKey("primary", "quiet-cities"),
          contentType: "application/x-httpd-php",
          body: "secret",
        },
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });

    await expect(
      putPrivateObject(env, {
        objectKey: editorialObjectKey("primary", "quiet-cities"),
        contentType: "application/x-httpd-php",
        body: "secret",
      }),
    ).rejects.toMatchObject({ kind: "invalid_input", status: 400 });
  });
});
