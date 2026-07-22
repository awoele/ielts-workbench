import { useCallback, useEffect, useState } from "react";

import {
  parseCatalog,
  type CatalogResponse,
} from "../../shared/catalog";
import { api } from "../api/client";

type CatalogState =
  | { status: "loading"; catalog: null; error: null }
  | { status: "ready"; catalog: CatalogResponse; error: null }
  | { status: "error"; catalog: null; error: string };

export function useCatalog(): CatalogState & { retry: () => void } {
  const [requestVersion, setRequestVersion] = useState(0);
  const [state, setState] = useState<CatalogState>({
    status: "loading",
    catalog: null,
    error: null,
  });

  const retry = useCallback(() => {
    setState({ status: "loading", catalog: null, error: null });
    setRequestVersion((version) => version + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    void api
      .request<unknown>("/api/v1/catalog", { signal: controller.signal })
      .then((response) => parseCatalog(response))
      .then((catalog) => {
        if (active) {
          setState({ status: "ready", catalog, error: null });
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setState({
            status: "error",
            catalog: null,
            error: "题库暂时无法加载。请检查网络后重试。",
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestVersion]);

  return { ...state, retry };
}
