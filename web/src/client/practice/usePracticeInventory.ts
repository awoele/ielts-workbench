import { useCallback, useEffect, useMemo, useState } from "react";

import type { PracticeSetSummary } from "../../shared/practice";
import { practiceApi } from "../api/client";
import { useCatalog } from "../catalog/useCatalog";
import { LIVE_PRACTICE_ITEMS } from "./live-practice-items";
import {
  buildPracticeIndex,
  type PracticeIndexItem,
} from "./question-index";

export type PracticeInventoryStatus =
  | "loading"
  | "ready"
  | "partial"
  | "error";

export interface UsePracticeInventoryResult {
  readonly status: PracticeInventoryStatus;
  readonly items: readonly PracticeIndexItem[];
  readonly directSets: readonly PracticeSetSummary[];
  readonly retry: () => void;
}

type DirectInventoryState =
  | { readonly status: "loading"; readonly sets: readonly [] }
  | {
      readonly status: "ready";
      readonly sets: readonly PracticeSetSummary[];
    }
  | { readonly status: "error"; readonly sets: readonly [] };

function resolveInventoryStatus(
  directStatus: DirectInventoryState["status"],
  catalogStatus: ReturnType<typeof useCatalog>["status"],
  itemCount: number,
): PracticeInventoryStatus {
  if (directStatus === "loading" || catalogStatus === "loading") {
    return "loading";
  }
  if (directStatus === "ready" && catalogStatus === "ready") {
    return "ready";
  }
  return itemCount > 0 ? "partial" : "error";
}

export function usePracticeInventory(): UsePracticeInventoryResult {
  const catalogState = useCatalog();
  const [requestVersion, setRequestVersion] = useState(0);
  const [directState, setDirectState] = useState<DirectInventoryState>({
    status: "loading",
    sets: [],
  });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    void practiceApi
      .list({ signal: controller.signal })
      .then((response) => {
        if (active) {
          setDirectState({ status: "ready", sets: response.sets });
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setDirectState({ status: "error", sets: [] });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestVersion]);

  const directSets = directState.sets;
  const catalogItems =
    catalogState.status === "ready" ? catalogState.catalog.items : [];
  const items = useMemo(
    () =>
      buildPracticeIndex(
        directSets,
        catalogItems,
        LIVE_PRACTICE_ITEMS,
      ),
    [catalogItems, directSets],
  );

  const retry = useCallback(() => {
    setDirectState({ status: "loading", sets: [] });
    setRequestVersion((version) => version + 1);
    catalogState.retry();
  }, [catalogState.retry]);

  return {
    status: resolveInventoryStatus(
      directState.status,
      catalogState.status,
      items.length,
    ),
    items,
    directSets,
    retry,
  };
}
