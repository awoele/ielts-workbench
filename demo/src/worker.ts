interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const securityHeaders = Object.freeze({
  "Content-Security-Policy":
    "default-src 'self'; base-uri 'none'; connect-src 'none'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; manifest-src 'self'; object-src 'none'; script-src 'self'; style-src 'self'; worker-src 'none'",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
});

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return withSecurityHeaders(
        Response.json(
          {
            error: {
              code: "demo_static_only",
              message: "The public demo has no private API connection.",
            },
          },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const lastPathSegment = url.pathname.split("/").at(-1) ?? "";
    const isDocumentRoute =
      (request.method === "GET" || request.method === "HEAD") &&
      !lastPathSegment.includes(".");

    if (assetResponse.status === 404 && isDocumentRoute) {
      const indexUrl = new URL("/index.html", url);
      const indexRequest = new Request(indexUrl, {
        method: request.method,
        headers: request.headers,
      });
      return withSecurityHeaders(await env.ASSETS.fetch(indexRequest));
    }

    return withSecurityHeaders(assetResponse);
  },
};
