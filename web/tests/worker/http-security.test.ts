import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import {
  ApiError,
  apiErrorResponse,
} from "../../src/worker/http/errors";
import {
  assertGetOrigin,
  assertMutationOrigin,
} from "../../src/worker/http/origin";
import {
  applyApiSecurityHeaders,
  DOCUMENT_CONTENT_SECURITY_POLICY,
  PERMISSIONS_POLICY,
} from "../../src/worker/http/security-headers";
import staticHeaders from "../../public/_headers?raw";

type SecurityEnv = Parameters<typeof assertMutationOrigin>[1];

const productionEnv = {
  ENVIRONMENT: "production",
} satisfies SecurityEnv;
const previewEnv = { ENVIRONMENT: "preview" } satisfies SecurityEnv;
const localEnv = { ENVIRONMENT: "local" } satisfies SecurityEnv;

function mutationRequest(url: string, origin?: string): Request {
  return new Request(url, {
    method: "POST",
    headers: origin === undefined ? undefined : { Origin: origin },
  });
}

function expectInvalidOrigin(action: () => void): void {
  expect(action).toThrowError(
    expect.objectContaining({
      status: 403,
      code: "invalid_origin",
      message: "Request origin is not allowed.",
    }),
  );
}

describe("ApiError", () => {
  it("serializes the stable JSON contract without leaking extra properties", async () => {
    const response = apiErrorResponse(
      new ApiError(422, "invalid_body", "Request body is invalid.", {
        access_phrase: "Required.",
      }),
    );

    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toBe(
      "application/json; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: {
        code: "invalid_body",
        message: "Request body is invalid.",
        fields: { access_phrase: "Required." },
      },
    });
  });

  it("omits fields when no field errors exist", async () => {
    const response = apiErrorResponse(
      new ApiError(401, "invalid_credentials", "Credentials are invalid."),
    );

    expect(await response.json()).toEqual({
      error: {
        code: "invalid_credentials",
        message: "Credentials are invalid.",
      },
    });
  });
});

describe("origin validation", () => {
  it.each([productionEnv, previewEnv])(
    "requires the exact request origin in $ENVIRONMENT",
    (env) => {
      expect(() =>
        assertMutationOrigin(
          mutationRequest("https://study.example/api/v1/auth/logout", "https://study.example"),
          env,
        ),
      ).not.toThrow();

      expectInvalidOrigin(() =>
        assertMutationOrigin(
          mutationRequest("https://study.example/api/v1/auth/logout"),
          env,
        ),
      );
      expectInvalidOrigin(() =>
        assertMutationOrigin(
          mutationRequest(
            "https://study.example/api/v1/auth/logout",
            "https://awoele.github.io",
          ),
          env,
        ),
      );
      expectInvalidOrigin(() =>
        assertMutationOrigin(
          mutationRequest(
            "https://study.example/api/v1/auth/logout",
            "https://study.example.evil.test",
          ),
          env,
        ),
      );
      expectInvalidOrigin(() =>
        assertMutationOrigin(
          mutationRequest(
            "http://study.example/api/v1/auth/logout",
            "http://study.example",
          ),
          env,
        ),
      );
    },
  );

  it("accepts exact localhost and IPv4 loopback origins on arbitrary ports", () => {
    for (const url of [
      "http://localhost:5173/api/v1/auth/login",
      "http://127.0.0.1:8787/api/v1/auth/login",
    ]) {
      const origin = new URL(url).origin;
      expect(() =>
        assertMutationOrigin(mutationRequest(url, origin), localEnv),
      ).not.toThrow();
    }
  });

  it.each([
    ["http://localhost:5173/api/v1/auth/login", undefined],
    ["http://localhost:5173/api/v1/auth/login", "http://localhost:5174"],
    ["http://localhost:5173/api/v1/auth/login", "http://127.0.0.1:5173"],
    ["http://127.0.0.1:8787/api/v1/auth/login", "http://localhost:8787"],
    ["https://localhost:5173/api/v1/auth/login", "https://localhost:5173"],
    ["http://[::1]:5173/api/v1/auth/login", "http://[::1]:5173"],
    ["http://example.test:5173/api/v1/auth/login", "http://example.test:5173"],
  ])("rejects an unsafe local mutation for %s", (url, origin) => {
    expectInvalidOrigin(() =>
      assertMutationOrigin(mutationRequest(url, origin), localEnv),
    );
  });

  it("allows GETs without Origin and validates Origin when present", () => {
    expect(() =>
      assertGetOrigin(
        new Request("https://study.example/api/v1/auth/session"),
        productionEnv,
      ),
    ).not.toThrow();
    expect(() =>
      assertGetOrigin(
        new Request("https://study.example/api/v1/auth/session", {
          headers: { Origin: "https://study.example" },
        }),
        productionEnv,
      ),
    ).not.toThrow();
    expectInvalidOrigin(() =>
      assertGetOrigin(
        new Request("https://study.example/api/v1/auth/session", {
          headers: { Origin: "https://awoele.github.io" },
        }),
        productionEnv,
      ),
    );
  });
});

describe("API and static security headers", () => {
  it("applies the policy to public API responses without changing their cache contract", async () => {
    const health = await SELF.fetch("https://study.example/api/v1/health");
    const catalog = await SELF.fetch("https://study.example/api/v1/catalog");

    for (const response of [health, catalog]) {
      expect(response.headers.get("content-security-policy")).toBe(
        DOCUMENT_CONTENT_SECURITY_POLICY,
      );
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("permissions-policy")).toBe(
        PERMISSIONS_POLICY,
      );
      expect(response.headers.has("access-control-allow-origin")).toBe(false);
    }
    expect(health.headers.get("cache-control")).toBe("no-store");
    expect(catalog.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=86400",
    );
  });

  it("applies the document security policy without enabling CORS", () => {
    const response = applyApiSecurityHeaders(
      new Response("ok", {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=300",
        },
      }),
    );

    expect(response.headers.get("content-security-policy")).toBe(
      DOCUMENT_CONTENT_SECURITY_POLICY,
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("permissions-policy")).toBe(
      PERMISSIONS_POLICY,
    );
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300",
    );
    expect(response.headers.has("access-control-allow-origin")).toBe(false);
  });

  it("forces private API responses to no-store", () => {
    const response = applyApiSecurityHeaders(
      new Response(null, {
        status: 204,
        headers: { "Cache-Control": "public, max-age=300" },
      }),
      { private: true },
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps the static document policy aligned with the Worker policy", () => {
    expect(staticHeaders).toContain("/*");
    expect(staticHeaders).toContain(
      `Content-Security-Policy: ${DOCUMENT_CONTENT_SECURITY_POLICY}`,
    );
    expect(staticHeaders).toContain("X-Content-Type-Options: nosniff");
    expect(staticHeaders).toContain("Referrer-Policy: no-referrer");
    expect(staticHeaders).toContain(
      `Permissions-Policy: ${PERMISSIONS_POLICY}`,
    );
    expect(staticHeaders.toLowerCase()).not.toContain(
      "access-control-allow-origin",
    );
  });
});
