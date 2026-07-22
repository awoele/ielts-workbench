export interface HealthResponse {
  schema_version: "health.v1";
  status: "ok";
  app_version: string;
}

export interface ErrorResponse {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export interface LoginRequest {
  access_phrase: string;
}

export type SessionResponse =
  | { authenticated: false }
  | { authenticated: true; expires_at: string };
