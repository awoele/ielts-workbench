import { useCallback, useEffect, useState } from "react";

export const FAVORITE_EVENT = "ielts-workbench:practice-favorites-changed";
export const FAVORITE_STORAGE_KEY =
  "ielts-workbench.practice-favorites.v1";

type FavoriteStorage = Pick<Storage, "getItem" | "setItem">;

function getDefaultStorage(): FavoriteStorage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeFavoriteIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const ids = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  return [...new Set(ids)];
}

function notifyFavoriteChange(favoriteIds: readonly string[]): void {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<string[]>(FAVORITE_EVENT, {
      detail: [...favoriteIds],
    }),
  );
}

export function loadFavoriteIds(storage?: FavoriteStorage): string[] {
  const target = storage ?? getDefaultStorage();
  if (!target) {
    return [];
  }

  try {
    const stored = target.getItem(FAVORITE_STORAGE_KEY);
    return stored === null ? [] : normalizeFavoriteIds(JSON.parse(stored));
  } catch {
    return [];
  }
}

function saveFavoriteIds(
  favoriteIds: readonly string[],
  storage?: FavoriteStorage,
): string[] {
  const next = normalizeFavoriteIds(favoriteIds);
  const target = storage ?? getDefaultStorage();

  if (target) {
    try {
      target.setItem(FAVORITE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return loadFavoriteIds(storage);
    }
  }

  if (storage === undefined) {
    notifyFavoriteChange(next);
  }

  return next;
}

export function toggleFavoriteId(
  id: string,
  storage?: FavoriteStorage,
): string[] {
  const normalizedId = id.trim();
  const current = loadFavoriteIds(storage);
  if (normalizedId.length === 0) {
    return current;
  }

  return saveFavoriteIds(
    current.includes(normalizedId)
      ? current.filter((favoriteId) => favoriteId !== normalizedId)
      : [...current, normalizedId],
    storage,
  );
}

export function removeFavoriteId(
  id: string,
  storage?: FavoriteStorage,
): string[] {
  const normalizedId = id.trim();
  const current = loadFavoriteIds(storage);
  return saveFavoriteIds(
    current.filter((favoriteId) => favoriteId !== normalizedId),
    storage,
  );
}

export function usePracticeFavorites(): {
  favoriteIds: string[];
  isFavorite: (id: string) => boolean;
  toggleFavorite: (id: string) => void;
  removeFavorite: (id: string) => void;
} {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadFavoriteIds(),
  );

  useEffect(() => {
    const syncFavorites = (event: Event) => {
      if (event instanceof CustomEvent) {
        setFavoriteIds(normalizeFavoriteIds(event.detail));
        return;
      }
      setFavoriteIds(loadFavoriteIds());
    };
    const syncOtherTab = (event: StorageEvent) => {
      if (event.key === FAVORITE_STORAGE_KEY) {
        setFavoriteIds(loadFavoriteIds());
      }
    };

    window.addEventListener(FAVORITE_EVENT, syncFavorites);
    window.addEventListener("storage", syncOtherTab);
    return () => {
      window.removeEventListener(FAVORITE_EVENT, syncFavorites);
      window.removeEventListener("storage", syncOtherTab);
    };
  }, []);

  const isFavorite = useCallback(
    (id: string) => favoriteIds.includes(id),
    [favoriteIds],
  );
  const toggleFavorite = useCallback((id: string) => {
    setFavoriteIds(toggleFavoriteId(id));
  }, []);
  const removeFavorite = useCallback((id: string) => {
    setFavoriteIds(removeFavoriteId(id));
  }, []);

  return {
    favoriteIds,
    isFavorite,
    toggleFavorite,
    removeFavorite,
  };
}
