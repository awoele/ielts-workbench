export const SESSION_COOKIE_NAME = "ielts_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

function getCookieHeader(requestOrHeader: Request | string | null): string | null {
  if (requestOrHeader instanceof Request) {
    return requestOrHeader.headers.get("Cookie");
  }

  return requestOrHeader;
}

export function isSessionToken(value: string): boolean {
  return SESSION_TOKEN_PATTERN.test(value);
}

export function readSessionCookie(
  requestOrHeader: Request | string | null,
): string | null {
  const cookieHeader = getCookieHeader(requestOrHeader);

  if (cookieHeader === null) {
    return null;
  }

  let sessionToken: string | null = null;

  for (const segment of cookieHeader.split(";")) {
    const separatorIndex = segment.indexOf("=");

    if (separatorIndex < 0) {
      continue;
    }

    const name = segment.slice(0, separatorIndex).trim();

    if (name !== SESSION_COOKIE_NAME) {
      continue;
    }

    // Duplicate cookies are ambiguous across proxies and paths, so reject the
    // entire header rather than choosing the first or last value.
    if (sessionToken !== null) {
      return null;
    }

    sessionToken = segment.slice(separatorIndex + 1).trim();
  }

  return sessionToken !== null && isSessionToken(sessionToken)
    ? sessionToken
    : null;
}

export interface SessionCookieOptions {
  secure?: boolean;
}

function secureAttribute(options: SessionCookieOptions = {}): string[] {
  return options.secure === false ? [] : ["Secure"];
}

export function createSessionCookie(
  token: string,
  options: SessionCookieOptions = {},
): string {
  if (!isSessionToken(token)) {
    throw new Error("Cannot create a session cookie from an invalid token.");
  }

  return [
    `${SESSION_COOKIE_NAME}=${token}`,
    "HttpOnly",
    ...secureAttribute(options),
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ].join("; ");
}

export function clearSessionCookie(
  options: SessionCookieOptions = {},
): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    ...secureAttribute(options),
    "SameSite=Strict",
    "Path=/",
    "Max-Age=0",
  ].join("; ");
}
