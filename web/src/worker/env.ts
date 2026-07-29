export interface Env {
  APP_VERSION: string;
  ASSETS?: Fetcher;
  AUTH_ACCESS_VERIFIER: string;
  DB: D1Database;
  ENVIRONMENT: "local" | "preview" | "production";
  GEMINI_API_KEY?: string;
  GCS_GATEWAY_URL?: string;
  GCS_GATEWAY_SECRET?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON_B64?: string;
  GOOGLE_CLOUD_PROJECT?: string;
  AGENT_SEARCH_LOCATION?: string;
  AGENT_SEARCH_DATA_STORE_ID?: string;
  GCS_BUCKET_NAME?: string;
  IELTS_CLOUD_READ_TOKEN_HASH?: string;
}
