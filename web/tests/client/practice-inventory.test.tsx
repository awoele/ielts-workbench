import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CatalogResponse } from "../../src/shared/catalog";
import type {
  PracticeSetListResponse,
  PracticeSetSummary,
} from "../../src/shared/practice";
import { usePracticeInventory } from "../../src/client/practice/usePracticeInventory";

const SET_ID = "direct-reading-set-one";

const directSet: PracticeSetSummary = {
  set_id: SET_ID,
  revision: 1,
  slug: SET_ID,
  title: "Direct reading set one",
  description: "Original Academic Reading practice.",
  exam_variant: "academic",
  skill: "reading",
  source_class: "synthetic",
  public_label: "ORIGINAL PRACTICE",
  duration_seconds: 1_200,
  question_count: 12,
  task_types: ["multiple_choice"],
};

const catalog: CatalogResponse = {
  schema_version: "catalog.v1",
  items: [],
};

const practiceSets: PracticeSetListResponse = {
  schema_version: "practice-set-list.v1",
  sets: [directSet],
};

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requestPath(input: RequestInfo | URL): string {
  return new URL(String(input), "https://ielts.example").pathname;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if (requestPath(input) === "/api/v1/practice/sets") {
        return jsonResponse(practiceSets);
      }
      if (requestPath(input) === "/api/v1/catalog") {
        return jsonResponse(catalog);
      }
      return new Response(null, { status: 404 });
    }),
  );
});

describe("usePracticeInventory", () => {
  it("loads one reusable index and retries both remote inventories", async () => {
    const { result } = renderHook(() => usePracticeInventory());

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(
      result.current.items.some((item) => item.id === `direct:${SET_ID}`),
    ).toBe(true);
    expect(result.current.directSets).toEqual([directSet]);

    act(() => result.current.retry());
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));

    const fetchMock = vi.mocked(fetch);
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        requestPath(input) === "/api/v1/practice/sets",
      ),
    ).toHaveLength(2);
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        requestPath(input) === "/api/v1/catalog",
      ),
    ).toHaveLength(2);
  });

  it("keeps available content and reports a partial inventory", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (requestPath(input) === "/api/v1/practice/sets") {
          return jsonResponse({ error: "offline" }, 503);
        }
        if (requestPath(input) === "/api/v1/catalog") {
          return jsonResponse(catalog);
        }
        return new Response(null, { status: 404 });
      }),
    );

    const { result } = renderHook(() => usePracticeInventory());

    await waitFor(() => expect(result.current.status).toBe("partial"));
    expect(result.current.directSets).toEqual([]);
    expect(result.current.items.length).toBeGreaterThan(0);
    expect(result.current.items.every((item) => item.kind === "website")).toBe(
      true,
    );
  });

  it("keeps direct practice available when the catalog request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (requestPath(input) === "/api/v1/practice/sets") {
          return jsonResponse(practiceSets);
        }
        if (requestPath(input) === "/api/v1/catalog") {
          return jsonResponse({ error: "offline" }, 503);
        }
        return new Response(null, { status: 404 });
      }),
    );

    const { result } = renderHook(() => usePracticeInventory());

    await waitFor(() => expect(result.current.status).toBe("partial"));
    expect(result.current.directSets).toEqual([directSet]);
    expect(
      result.current.items.some((item) => item.id === `direct:${SET_ID}`),
    ).toBe(true);
  });

  it("aborts both pending inventory requests when unmounted", () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>(() => {
            if (init?.signal !== null && init?.signal !== undefined) {
              signals.push(init.signal);
            }
          }),
      ),
    );

    const { unmount } = renderHook(() => usePracticeInventory());
    expect(signals).toHaveLength(2);

    unmount();

    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
});
