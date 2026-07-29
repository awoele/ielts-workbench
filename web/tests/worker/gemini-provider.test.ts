import { afterEach, describe, expect, it, vi } from "vitest";

import {
  GEMINI_MODEL,
  GeminiProviderError,
  generateGeminiStructured,
} from "../../src/worker/ai/gemini";

interface TestPayload {
  answer: string;
}

const request = {
  systemInstruction: "Return a grounded test result.",
  input: "Synthetic learner input.",
  schema: {
    type: "object",
    additionalProperties: false,
    properties: { answer: { type: "string" } },
    required: ["answer"],
  },
  maxOutputTokens: 320,
};

function interactionResponse(
  output: unknown = { answer: "grounded" },
): Response {
  return new Response(
    JSON.stringify({
      model: GEMINI_MODEL,
      status: "completed",
      steps: [
        {
          type: "model_output",
          status: "done",
          content: [{ type: "text", text: JSON.stringify(output) }],
        },
      ],
      usage: {
        total_input_tokens: 21,
        total_output_tokens: 8,
        total_tokens: 31,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function providerResponse(
  status: number,
  code: string,
  message = "provider details must not escape",
): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function expectProviderFailure(
  response: Response,
  kind: GeminiProviderError["kind"],
): Promise<GeminiProviderError> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  try {
    await generateGeminiStructured<TestPayload>(request, {
      GEMINI_API_KEY: "test-gemini-key",
    });
  } catch (error) {
    expect(error).toBeInstanceOf(GeminiProviderError);
    expect(error).toMatchObject({ kind });
    expect((error as Error).message).not.toContain("provider details");
    return error as GeminiProviderError;
  }
  throw new Error("Expected Gemini provider request to fail.");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gemini Interactions structured provider", () => {
  it("uses the stateless Interactions endpoint and structured JSON format", async () => {
    const fetchMock = vi.fn().mockResolvedValue(interactionResponse());
    vi.stubGlobal("fetch", fetchMock);

    await generateGeminiStructured<TestPayload>(request, {
      GEMINI_API_KEY: "test-gemini-key",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe(
      "test-gemini-key",
    );
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
    expect(init.signal).toBeInstanceOf(AbortSignal);

    expect(JSON.parse(String(init.body))).toEqual({
      model: GEMINI_MODEL,
      input: request.input,
      system_instruction: request.systemInstruction,
      store: false,
      response_format: [
        {
          type: "text",
          mime_type: "application/json",
          schema: request.schema,
        },
      ],
      generation_config: {
        max_output_tokens: request.maxOutputTokens,
        thinking_level: "minimal",
      },
    });
  });

  it("extracts the final model text and normalizes usage", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(interactionResponse()));

    await expect(
      generateGeminiStructured<TestPayload>(request, {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).resolves.toEqual({
      data: { answer: "grounded" },
      model: GEMINI_MODEL,
      usage: { input_tokens: 21, output_tokens: 8, total_tokens: 31 },
    });
  });

  it("maps timeouts without exposing transport details", async () => {
    const timeout = new Error("private timeout details");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    await expect(
      generateGeminiStructured<TestPayload>(request, {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({
      kind: "timeout",
      status: 504,
      message: "Gemini response timed out.",
    });
  });

  it("maps policy refusals from successful or failed interactions", async () => {
    const error = await expectProviderFailure(
      new Response(
        JSON.stringify({
          status: "failed",
          error: {
            code: "content_blocked",
            message: "provider details must not escape",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
      "refused",
    );

    expect(error.status).toBe(502);
  });

  it.each([
    [401, "authentication"],
    [403, "permission_denied"],
  ])("maps %i authentication failures", async (status, code) => {
    const error = await expectProviderFailure(
      providerResponse(status, code),
      "invalid_key",
    );
    expect(error.status).toBe(503);
  });

  it("maps 429 quota and rate-limit failures", async () => {
    const error = await expectProviderFailure(
      providerResponse(429, "quota_exceeded"),
      "quota_exhausted",
    );
    expect(error.status).toBe(503);
  });

  it("maps 5xx failures without exposing provider diagnostics", async () => {
    const error = await expectProviderFailure(
      providerResponse(503, "service_unavailable"),
      "provider_error",
    );
    expect(error.status).toBe(502);
  });

  it("rejects empty and malformed provider results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ status: "completed", steps: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      generateGeminiStructured<TestPayload>(request, {
        GEMINI_API_KEY: "test-gemini-key",
      }),
    ).rejects.toMatchObject({
      kind: "invalid_response",
      status: 502,
    });
  });

  it("rejects calls without a configured server key", async () => {
    await expect(
      generateGeminiStructured<TestPayload>(request, {}),
    ).rejects.toMatchObject({
      kind: "not_configured",
      status: 503,
    });
  });
});
