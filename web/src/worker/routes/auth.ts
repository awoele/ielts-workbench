import { Hono } from "hono";
import { z } from "zod";

import type { SessionResponse } from "../../shared/contracts";
import { clearSessionCookie, createSessionCookie } from "../auth/cookies";
import {
  deriveLoginActorHash,
  LoginRateLimiter,
  type LoginRateLimitStatus,
} from "../auth/login-rate-limit";
import {
  issueSession,
  readSession,
  revokeSession,
} from "../auth/session";
import { verifyAccessPhrase } from "../auth/crypto";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import {
  ApiError,
  apiErrorResponse,
  isApiError,
} from "../http/errors";
import { assertGetOrigin, assertMutationOrigin } from "../http/origin";
import { applyApiSecurityHeaders } from "../http/security-headers";

const LOGIN_BODY_LIMIT_BYTES = 4 * 1024;

const LoginRequestSchema = z
  .object({
    access_phrase: z.string().min(1).max(LOGIN_BODY_LIMIT_BYTES),
  })
  .strict();

export const authRoutes = new Hono<{ Bindings: Env }>();

function privateResponse(
  body: BodyInit | null,
  init: ResponseInit,
): Response {
  return applyApiSecurityHeaders(new Response(body, init), { private: true });
}

function privateJson(body: SessionResponse): Response {
  return privateResponse(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function privateNoContent(headers?: HeadersInit): Response {
  return privateResponse(null, { status: 204, headers });
}

function shouldUseSecureCookie(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

async function readBoundedJson(request: Request): Promise<unknown> {
  const declaredLength = request.headers.get("Content-Length");

  if (
    declaredLength !== null &&
    /^\d+$/u.test(declaredLength) &&
    Number(declaredLength) > LOGIN_BODY_LIMIT_BYTES
  ) {
    throw new ApiError(
      413,
      "payload_too_large",
      "Request body exceeds 4 KiB.",
    );
  }

  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  if (request.body !== null) {
    const reader = request.body.getReader();

    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      byteLength += value.byteLength;
      if (byteLength > LOGIN_BODY_LIMIT_BYTES) {
        await reader.cancel();
        throw new ApiError(
          413,
          "payload_too_large",
          "Request body exceeds 4 KiB.",
        );
      }

      chunks.push(value);
    }
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false,
    }).decode(bytes);
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(
      400,
      "invalid_json",
      "Request body must be valid JSON.",
    );
  }
}

async function readLoginRequest(
  request: Request,
): Promise<{ access_phrase: string }> {
  const parsed = LoginRequestSchema.safeParse(await readBoundedJson(request));

  if (!parsed.success) {
    throw new ApiError(400, "invalid_request", "Login request is invalid.");
  }

  return parsed.data;
}

function loginRateLimited(status: LoginRateLimitStatus): Response {
  const response = apiErrorResponse(
    new ApiError(
      429,
      "login_rate_limited",
      "Too many login attempts. Try again later.",
    ),
  );
  const headers = new Headers(response.headers);
  headers.set("Retry-After", String(status.retryAfterSeconds ?? 900));

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function invalidCredentials(): Response {
  return apiErrorResponse(
    new ApiError(401, "invalid_credentials", "Access phrase is invalid."),
  );
}

async function handleApiErrors(
  operation: () => Promise<Response>,
): Promise<Response> {
  try {
    return await operation();
  } catch (error) {
    if (isApiError(error)) {
      return apiErrorResponse(error);
    }
    throw error;
  }
}

authRoutes.post("/login", (context) =>
  handleApiErrors(async () => {
    const request = context.req.raw;
    assertMutationOrigin(request, context.env);

    const actorHash = await deriveLoginActorHash(
      request,
      context.env.AUTH_ACCESS_VERIFIER,
    );
    const limiter = new LoginRateLimiter(context.env.DB);
    const currentStatus = await limiter.check(actorHash);

    if (currentStatus.blocked) {
      return loginRateLimited(currentStatus);
    }

    const { access_phrase: accessPhrase } = await readLoginRequest(request);
    const isValid = await verifyAccessPhrase(
      accessPhrase,
      context.env.AUTH_ACCESS_VERIFIER,
    );

    if (!isValid) {
      const failureStatus = await limiter.recordFailure(actorHash);
      return failureStatus.blocked
        ? loginRateLimited(failureStatus)
        : invalidCredentials();
    }

    await limiter.clear(actorHash);
    const issued = await issueSession(new SessionRepository(context.env.DB));

    return privateNoContent({
      "Set-Cookie": createSessionCookie(issued.token, {
        secure: shouldUseSecureCookie(request),
      }),
    });
  }),
);

authRoutes.get("/session", (context) =>
  handleApiErrors(async () => {
    const request = context.req.raw;
    assertGetOrigin(request, context.env);

    const session = await readSession(
      request,
      new SessionRepository(context.env.DB),
    );
    const response: SessionResponse =
      session === null
        ? { authenticated: false }
        : { authenticated: true, expires_at: session.expiresAt };

    return privateJson(response);
  }),
);

authRoutes.post("/logout", (context) =>
  handleApiErrors(async () => {
    const request = context.req.raw;
    assertMutationOrigin(request, context.env);

    await revokeSession(request, new SessionRepository(context.env.DB));

    return privateNoContent({
      "Set-Cookie": clearSessionCookie({
        secure: shouldUseSecureCookie(request),
      }),
    });
  }),
);
