import { env } from "cloudflare:workers";
import { SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import type { ErrorResponse } from "../../src/shared/contracts";

interface AiReviewTestEnv {
  DB: D1Database;
}

const testEnv = env as unknown as AiReviewTestEnv;
const ORIGIN = "http://localhost:5173";
const ACCESS_PHRASE = "test-access-phrase";
const AI_REVIEW_URL = `${ORIGIN}/api/v1/ai-review`;
const LOGIN_URL = `${ORIGIN}/api/v1/auth/login`;

function request(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(AI_REVIEW_URL, {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function login(): Promise<string> {
  const response = await SELF.fetch(
    new Request(LOGIN_URL, {
      method: "POST",
      headers: {
        Origin: ORIGIN,
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.88",
      },
      body: JSON.stringify({ access_phrase: ACCESS_PHRASE }),
    }),
  );
  expect(response.status).toBe(204);
  return response.headers.get("Set-Cookie")?.split(";", 1)[0] ?? "";
}

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM login_attempts"),
    testEnv.DB.prepare("DELETE FROM authenticated_rate_limits"),
  ]);
});

describe("POST /api/v1/ai-review", () => {
  it("requires an authenticated session", async () => {
    const response = await SELF.fetch(
      request({
        kind: "writing_task_2",
        question: "Discuss both views and give your opinion.",
        response: "I think both views have some value.",
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "authentication_required",
        message: "An authenticated session is required.",
      },
    });
  });

  it("reports a stable configuration error when the server key is absent", async () => {
    const cookie = await login();
    const response = await SELF.fetch(
      request(
        {
          kind: "writing_task_2",
          question: "Discuss both views and give your opinion.",
          response:
            "Some people prefer public transport, while others prefer private cars. I believe cities need both, but public transport should be improved first.",
        },
        { Cookie: cookie },
      ),
    );

    expect(response.status).toBe(503);
    expect(await response.json<ErrorResponse>()).toEqual({
      error: {
        code: "ai_review_not_configured",
        message:
          "AI review is not configured. Set GEMINI_API_KEY on the Worker.",
      },
    });
  });
});
