import type { Env } from "../env";
import { ApiError } from "./errors";

type OriginEnv = Pick<Env, "ENVIRONMENT">;

function invalidOrigin(): never {
  throw new ApiError(
    403,
    "invalid_origin",
    "Request origin is not allowed.",
  );
}

function parseSerializedOrigin(origin: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return invalidOrigin();
  }

  if (
    parsed.origin !== origin ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.pathname !== "/" ||
    parsed.search !== "" ||
    parsed.hash !== ""
  ) {
    return invalidOrigin();
  }

  return parsed;
}

function isExplicitLocalHttpOrigin(url: URL): boolean {
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  );
}

function assertPresentOrigin(
  request: Request,
  origin: string,
  env: OriginEnv,
): void {
  const requestUrl = new URL(request.url);
  const originUrl = parseSerializedOrigin(origin);

  if (origin !== requestUrl.origin) {
    invalidOrigin();
  }

  if (env.ENVIRONMENT === "local") {
    if (
      !isExplicitLocalHttpOrigin(requestUrl) ||
      !isExplicitLocalHttpOrigin(originUrl)
    ) {
      invalidOrigin();
    }
    return;
  }

  if (requestUrl.protocol !== "https:" || originUrl.protocol !== "https:") {
    invalidOrigin();
  }

  if (
    env.ENVIRONMENT !== "preview" &&
    env.ENVIRONMENT !== "production"
  ) {
    invalidOrigin();
  }
}

export function assertMutationOrigin(
  request: Request,
  env: OriginEnv,
): void {
  const origin = request.headers.get("Origin");
  if (origin === null) {
    invalidOrigin();
  }

  assertPresentOrigin(request, origin, env);
}

export function assertGetOrigin(request: Request, env: OriginEnv): void {
  const origin = request.headers.get("Origin");
  if (origin === null) {
    return;
  }

  assertPresentOrigin(request, origin, env);
}
