export interface Env {
  APP_VERSION: string;
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
  ENVIRONMENT: "local" | "preview" | "production";
}
