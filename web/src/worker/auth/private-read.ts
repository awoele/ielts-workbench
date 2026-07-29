import { verifyAccessPhrase } from "./crypto";
import { readSession } from "./session";
import {
  PRIMARY_ACCOUNT_ID,
  SessionRepository,
} from "../db/session-repository";
import type { Env } from "../env";

const BEARER_PATTERN = /^Bearer ([\x21-\x7e]{1,512})$/u;

export async function verifyCloudReadToken(
  authorization: string | null,
  expectedHash: string | undefined,
): Promise<boolean> {
  if (authorization === null || expectedHash === undefined) {
    return false;
  }
  const match = BEARER_PATTERN.exec(authorization);
  if (match === null || match[1] === undefined) {
    return false;
  }
  return verifyAccessPhrase(match[1], expectedHash);
}

/**
 * Resolves the private read principal. An explicit Authorization header takes
 * precedence over cookies so an invalid bearer credential never silently
 * falls through to another authentication mechanism.
 */
export async function readPrivateAccountId(
  request: Request,
  env: Pick<Env, "DB" | "IELTS_CLOUD_READ_TOKEN_HASH">,
): Promise<typeof PRIMARY_ACCOUNT_ID | null> {
  const authorization = request.headers.get("Authorization");
  if (authorization !== null) {
    return (await verifyCloudReadToken(
      authorization,
      env.IELTS_CLOUD_READ_TOKEN_HASH,
    ))
      ? PRIMARY_ACCOUNT_ID
      : null;
  }

  const session = await readSession(request, new SessionRepository(env.DB));
  return session?.accountId ?? null;
}
