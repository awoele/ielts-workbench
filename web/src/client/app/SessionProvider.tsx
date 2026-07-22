import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { api, ApiError } from "../api/client";

export type SessionStatus = "checking" | "anonymous" | "authenticated";

export interface SessionContextValue {
  status: SessionStatus;
  expiresAt: string | null;
  error: string | null;
  login(accessPhrase: string): Promise<void>;
  logout(): Promise<void>;
  retry(): Promise<void>;
}

interface SessionState {
  status: SessionStatus;
  expiresAt: string | null;
  error: string | null;
}

const initialState: SessionState = {
  status: "checking",
  expiresAt: null,
  error: null,
};

const SessionContext = createContext<SessionContextValue | null>(null);

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  return new ApiError(
    0,
    "client_error",
    "暂时无法完成云端会话操作，请重试。",
  );
}

function parseSessionResponse(response: unknown): SessionState {
  if (response === null || typeof response !== "object") {
    throw new ApiError(
      200,
      "invalid_response",
      "云端返回了无法识别的会话状态，请重试。",
    );
  }

  const authenticated = Reflect.get(response, "authenticated");
  if (authenticated === false) {
    return { status: "anonymous", expiresAt: null, error: null };
  }

  const expiresAt = Reflect.get(response, "expires_at");
  if (
    authenticated === true &&
    typeof expiresAt === "string" &&
    Number.isFinite(Date.parse(expiresAt))
  ) {
    return {
      status: "authenticated",
      expiresAt,
      error: null,
    };
  }

  throw new ApiError(
    200,
    "invalid_response",
    "云端返回了无法识别的会话状态，请重试。",
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(initialState);

  const becomeAnonymous = useCallback(() => {
    setState({ status: "anonymous", expiresAt: null, error: null });
  }, []);

  const loadSession = useCallback(
    async (signal?: AbortSignal): Promise<SessionState | null> => {
      setState({ status: "checking", expiresAt: null, error: null });

      try {
        const response = await api.request<unknown>(
          "/api/v1/auth/session",
          { signal, onUnauthorized: becomeAnonymous },
        );
        const nextState = parseSessionResponse(response);
        setState(nextState);
        return nextState;
      } catch (error) {
        const apiError = toApiError(error);

        if (signal?.aborted === true) {
          return null;
        }
        if (apiError.status === 401) {
          becomeAnonymous();
          return { status: "anonymous", expiresAt: null, error: null };
        }

        setState({
          status: "checking",
          expiresAt: null,
          error: apiError.message,
        });
        return null;
      }
    },
    [becomeAnonymous],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSession(controller.signal);

    return () => controller.abort();
  }, [loadSession]);

  const login = useCallback(
    async (accessPhrase: string): Promise<void> => {
      setState((current) => ({ ...current, error: null }));

      try {
        await api.request<void>("/api/v1/auth/login", {
          method: "POST",
          body: { access_phrase: accessPhrase },
          onUnauthorized: becomeAnonymous,
        });
        const verifiedSession = await loadSession();
        if (verifiedSession?.status !== "authenticated") {
          setState({
            status: "anonymous",
            expiresAt: null,
            error: "口令已验证，但安全会话未能建立。请重新登录。",
          });
        }
      } catch (error) {
        const apiError = toApiError(error);
        setState((current) => ({
          status: apiError.status === 401 ? "anonymous" : current.status,
          expiresAt: apiError.status === 401 ? null : current.expiresAt,
          error: apiError.message,
        }));
      }
    },
    [becomeAnonymous, loadSession],
  );

  const logout = useCallback(async (): Promise<void> => {
    setState((current) => ({ ...current, error: null }));

    try {
      await api.request<void>("/api/v1/auth/logout", {
        method: "POST",
        onUnauthorized: becomeAnonymous,
      });
      becomeAnonymous();
    } catch (error) {
      const apiError = toApiError(error);
      setState((current) => ({
        status: apiError.status === 401 ? "anonymous" : current.status,
        expiresAt: apiError.status === 401 ? null : current.expiresAt,
        error: apiError.message,
      }));
    }
  }, [becomeAnonymous]);

  const retry = useCallback(async (): Promise<void> => {
    await loadSession();
  }, [loadSession]);

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status,
      expiresAt: state.expiresAt,
      error: state.error,
      login,
      logout,
      retry,
    }),
    [login, logout, retry, state],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);

  if (context === null) {
    throw new Error("useSession must be used within SessionProvider");
  }

  return context;
}
