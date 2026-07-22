export interface Env {
  APP_VERSION: string;
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
  ENVIRONMENT: "local" | "preview" | "production";
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
}
