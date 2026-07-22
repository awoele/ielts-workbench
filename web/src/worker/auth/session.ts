import type {
  SessionRecord,
  SessionRepository,
} from "../db/session-repository";
import { readSessionCookie } from "./cookies";
import { createSessionToken, hashSessionToken } from "./crypto";

export interface IssuedSession {
  token: string;
  session: SessionRecord;
}

export class SessionRequiredError extends Error {
  readonly code = "authentication_required";

  constructor() {
    super("An authenticated session is required.");
    this.name = "SessionRequiredError";
  }
}

export async function issueSession(
  repository: SessionRepository,
  now = new Date(),
): Promise<IssuedSession> {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const session = await repository.create(tokenHash, now);

  return { token, session };
}

export async function readSession(
  request: Request,
  repository: SessionRepository,
  now = new Date(),
): Promise<SessionRecord | null> {
  const token = readSessionCookie(request);

  if (token === null) {
    return null;
  }

  return repository.findValid(await hashSessionToken(token), now);
}

export async function requireSession(
  request: Request,
  repository: SessionRepository,
  now = new Date(),
): Promise<SessionRecord> {
  const session = await readSession(request, repository, now);

  if (session === null) {
    throw new SessionRequiredError();
  }

  return session;
}

export async function revokeSession(
  request: Request,
  repository: SessionRepository,
  now = new Date(),
): Promise<void> {
  const token = readSessionCookie(request);

  if (token === null) {
    return;
  }

  await repository.revoke(await hashSessionToken(token), now);
}
