import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const webRoot = fileURLToPath(new URL(".", import.meta.url));
const baseURL = "http://127.0.0.1:4199";
const e2eWranglerConfig = fileURLToPath(
  new URL("./tests/e2e/wrangler.e2e.json", import.meta.url),
);

export default defineConfig({
  testDir: "./tests/e2e",
  // A single local Cloudflare Worker serves every browser context. Keeping this
  // suite serial avoids dev-runtime contention and makes focus assertions stable.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    browserName: "chromium",
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4199 --strictPort",
    cwd: webRoot,
    env: {
      CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
      CLOUDFLARE_VITE_FORCE_LOCAL: "true",
      CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH: e2eWranglerConfig,
    },
    name: "IELTS Workbench local Worker",
    reuseExistingServer: false,
    timeout: 120_000,
    url: `${baseURL}/api/v1/health`,
  },
});
