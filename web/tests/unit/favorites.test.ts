// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FAVORITE_EVENT,
  FAVORITE_STORAGE_KEY,
  loadFavoriteIds,
  removeFavoriteId,
  toggleFavoriteId,
} from "../../src/client/practice/favorites";

function createStorage(initialValue: string | null = null) {
  let value = initialValue;

  return {
    getItem: vi.fn((key: string) =>
      key === FAVORITE_STORAGE_KEY ? value : null,
    ),
    setItem: vi.fn((key: string, nextValue: string) => {
      if (key === FAVORITE_STORAGE_KEY) {
        value = nextValue;
      }
    }),
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("practice favorites", () => {
  it("loads a clean, unique list and ignores damaged storage", () => {
    const storage = createStorage(
      JSON.stringify([
        "official:sample-one",
        " official:sample-one ",
        "",
        42,
        "website:lesson-one",
      ]),
    );

    expect(loadFavoriteIds(storage)).toEqual([
      "official:sample-one",
      "website:lesson-one",
    ]);
    expect(loadFavoriteIds(createStorage("{not-json"))).toEqual([]);
  });

  it("toggles and removes favorite IDs", () => {
    const storage = createStorage();

    expect(toggleFavoriteId("direct:set-one", storage)).toEqual([
      "direct:set-one",
    ]);
    expect(toggleFavoriteId("website:lesson-one", storage)).toEqual([
      "direct:set-one",
      "website:lesson-one",
    ]);
    expect(toggleFavoriteId("direct:set-one", storage)).toEqual([
      "website:lesson-one",
    ]);
    expect(removeFavoriteId("website:lesson-one", storage)).toEqual([]);
    expect(storage.setItem).toHaveBeenLastCalledWith(
      FAVORITE_STORAGE_KEY,
      "[]",
    );
  });

  it("notifies the page when the default favorites change", () => {
    const listener = vi.fn();
    window.addEventListener(FAVORITE_EVENT, listener);

    toggleFavoriteId("website:lesson-one");

    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail).toEqual([
      "website:lesson-one",
    ]);
    window.removeEventListener(FAVORITE_EVENT, listener);
  });
});
