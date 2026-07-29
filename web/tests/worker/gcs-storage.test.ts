import { afterEach, describe, expect, it, vi } from "vitest";

import {
  deletePrivateObject,
  editorialObjectKey,
  GCS_GATEWAY_MAX_OBJECT_BYTES,
  GcsStorageError,
  getPrivateObject,
  putPrivateObject,
} from "../../src/worker/storage/gcs";

const env = {
  GOOGLE_SERVICE_ACCOUNT_JSON_B64: "test-only-credential",
  GCS_BUCKET_NAME: "ielts-workbench-private-test",
};
const dependencies = {
  getAccessToken: vi.fn<() => Promise<string>>(),
};
const gatewayEnv = {
  GCS_GATEWAY_URL: "https://ielts-gcs-gateway-abcdef-uc.a.run.app",
  GCS_GATEWAY_SECRET: "gateway-test-secret-with-at-least-32-characters",
  GCS_BUCKET_NAME: "ielts-workbench-private-test",
  GOOGLE_SERVICE_ACCOUNT_JSON_B64: "oauth-fallback-must-not-run",
};

afterEach(() => {
  vi.unstubAllGlobals();
  dependencies.getAccessToken.mockReset();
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
    dependencies.getAccessToken.mockResolvedValue("oauth-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");

    const stored = await putPrivateObject(
      env,
      {
        objectKey,
        contentType: "application/json",
        body: '{"schema_version":"editorial-reader.v1"}',
      },
      dependencies,
    );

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
    dependencies.getAccessToken.mockResolvedValue("private-token");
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

    const stored = await getPrivateObject(env, objectKey, dependencies);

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

  it("prefers the Cloud Run gateway and uses owner-scoped encoded paths", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response('{"ok":true}', {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: '"gateway-etag"',
          },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey(
      "primary",
      "quiet-cities",
      "images/hero.webp",
    );

    await putPrivateObject(
      gatewayEnv,
      {
        objectKey,
        contentType: "image/webp",
        body: new Uint8Array([1, 2, 3]),
      },
      dependencies,
    );
    const stored = await getPrivateObject(gatewayEnv, objectKey, dependencies);
    await deletePrivateObject(gatewayEnv, objectKey, dependencies);

    expect(dependencies.getAccessToken).not.toHaveBeenCalled();
    expect(stored.etag).toBe('"gateway-etag"');
    const expectedUrl =
      "https://ielts-gcs-gateway-abcdef-uc.a.run.app/objects/editorial/primary/quiet-cities/images/hero.webp";
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      expectedUrl,
      expectedUrl,
      expectedUrl,
    ]);
    expect(fetchMock.mock.calls.map(([, init]) => init.method)).toEqual([
      "PUT",
      "GET",
      "DELETE",
    ]);
    for (const [, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(new Headers(init.headers).get("X-Ielts-Gcs-Gateway-Key")).toBe(
        gatewayEnv.GCS_GATEWAY_SECRET,
      );
      expect(new Headers(init.headers).has("Authorization")).toBe(false);
    }
  });

  it("fails closed for partial or unsafe gateway configuration", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");
    const input = {
      objectKey,
      contentType: "application/json",
      body: "{}",
    };

    await expect(
      putPrivateObject(
        {
          GCS_GATEWAY_URL: gatewayEnv.GCS_GATEWAY_URL,
          GOOGLE_SERVICE_ACCOUNT_JSON_B64: "configured-oauth-fallback",
          GCS_BUCKET_NAME: gatewayEnv.GCS_BUCKET_NAME,
        },
        input,
        dependencies,
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });
    await expect(
      putPrivateObject(
        {
          GCS_GATEWAY_URL: "http://metadata.google.internal",
          GCS_GATEWAY_SECRET: gatewayEnv.GCS_GATEWAY_SECRET,
          GCS_BUCKET_NAME: gatewayEnv.GCS_BUCKET_NAME,
        },
        input,
        dependencies,
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });
    await expect(
      putPrivateObject(
        {
          GCS_GATEWAY_URL: "https://example.com",
          GCS_GATEWAY_SECRET: gatewayEnv.GCS_GATEWAY_SECRET,
          GCS_BUCKET_NAME: gatewayEnv.GCS_BUCKET_NAME,
        },
        input,
        dependencies,
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });
    await expect(
      putPrivateObject(
        {
          GCS_GATEWAY_URL: `${gatewayEnv.GCS_GATEWAY_URL}/unexpected-path`,
          GCS_GATEWAY_SECRET: gatewayEnv.GCS_GATEWAY_SECRET,
          GCS_BUCKET_NAME: gatewayEnv.GCS_BUCKET_NAME,
        },
        input,
        dependencies,
      ),
    ).rejects.toMatchObject({ kind: "not_configured", status: 503 });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(dependencies.getAccessToken).not.toHaveBeenCalled();
  });

  it("enforces the Cloud Run request limit before sending content", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      putPrivateObject(
        gatewayEnv,
        {
          objectKey: editorialObjectKey("primary", "quiet-cities"),
          contentType: "application/octet-stream",
          body: new Uint8Array(GCS_GATEWAY_MAX_OBJECT_BYTES + 1),
        },
        dependencies,
      ),
    ).rejects.toMatchObject({ kind: "invalid_input", status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats deletion as idempotent and maps not-found reads safely", async () => {
    dependencies.getAccessToken.mockResolvedValue("private-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const objectKey = editorialObjectKey("primary", "quiet-cities");

    await expect(
      deletePrivateObject(env, objectKey, dependencies),
    ).resolves.toBeUndefined();
    await expect(
      getPrivateObject(env, objectKey, dependencies),
    ).rejects.toMatchObject({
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
