import { Hono } from "hono";

import { readSession } from "../auth/session";
import { AttemptRepository } from "../db/attempt-repository";
import { PracticeBankRepository } from "../db/practice-bank-repository";
import { SessionRepository } from "../db/session-repository";
import type { Env } from "../env";
import { ApiError } from "../http/errors";
import { assertGetOrigin } from "../http/origin";
import { analyzeProgress } from "../progress/analyze";

const MAX_PROGRESS_ATTEMPTS = 1_000;

export const progressRoutes = new Hono<{ Bindings: Env }>();

progressRoutes.get("/", async (context) => {
  const request = context.req.raw;
  assertGetOrigin(request, context.env);
  const session = await readSession(
    request,
    new SessionRepository(context.env.DB),
  );
  if (session === null) {
    throw new ApiError(
      401,
      "authentication_required",
      "An authenticated session is required.",
    );
  }

  const attemptRepository = new AttemptRepository(context.env.DB);
  const latest = await attemptRepository.listLatest(
    session.accountId,
    MAX_PROGRESS_ATTEMPTS,
  );

  const practiceSets = await new PracticeBankRepository(
    context.env.DB,
  ).listSets();
  const body = analyzeProgress(
    latest.records,
    practiceSets.sets,
    latest.syncSequence,
    latest.truncated,
  );
  return context.json(body, 200, { "Cache-Control": "no-store" });
});
