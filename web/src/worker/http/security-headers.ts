export const DOCUMENT_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'none'",
  "connect-src 'self'",
  "font-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src https://ielts.org https://breakingnewsenglish.com https://ieltsliz.com https://www.bbc.co.uk https://www.ieltsbuddy.com https://www.ielts-mentor.com https://www.ielts-writing.info",
  "img-src 'self' data:",
  "manifest-src 'self'",
  "media-src 'self' https://ielts.org",
  "object-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "worker-src 'self'",
].join("; ");

export const PERMISSIONS_POLICY =
  "camera=(), geolocation=(), microphone=(self)";

const CORS_RESPONSE_HEADERS = [
  "Access-Control-Allow-Credentials",
  "Access-Control-Allow-Headers",
  "Access-Control-Allow-Methods",
  "Access-Control-Allow-Origin",
  "Access-Control-Expose-Headers",
  "Access-Control-Max-Age",
] as const;

export interface ApiSecurityHeadersOptions {
  private?: boolean;
}

export function setApiSecurityHeaders(
  headers: Headers,
  options: ApiSecurityHeadersOptions = {},
): Headers {
  headers.set("Content-Security-Policy", DOCUMENT_CONTENT_SECURITY_POLICY);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", PERMISSIONS_POLICY);

  if (options.private === true) {
    headers.set("Cache-Control", "no-store");
  }

  for (const header of CORS_RESPONSE_HEADERS) {
    headers.delete(header);
  }

  return headers;
}

export function applyApiSecurityHeaders(
  response: Response,
  options: ApiSecurityHeadersOptions = {},
): Response {
  const headers = setApiSecurityHeaders(
    new Headers(response.headers),
    options,
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
