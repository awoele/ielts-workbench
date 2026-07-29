export interface Env {
  APP_VERSION: string;
  ASSETS?: Fetcher;
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
  ENVIRONMENT: "local" | "preview" | "production";
  IELTS_CLOUD_READ_TOKEN_HASH?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
}
