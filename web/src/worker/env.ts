export interface Env {
  APP_VERSION: string;
  ASSETS?: Fetcher;
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
  ENVIRONMENT: "local" | "preview" | "production";
  GEMINI_API_KEY?: string;
  IELTS_CLOUD_READ_TOKEN_HASH?: string;
}
