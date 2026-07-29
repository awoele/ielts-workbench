import {
  cloudflareTest,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      miniflare: {
        bindings: {
          // Fixed test-only digest for "test-access-phrase"; never deployed.
          AUTH_ACCESS_VERIFIER:
            "23cf64ab1a1f9893c933f5a0b081be728bbc864bade5f4f0ef5ee31bd010a1fc",
          // Fixed test-only digest for "test-cloud-read-token".
          IELTS_CLOUD_READ_TOKEN_HASH:
            "8a42b285c7499f568183e0f9e464763a609f8d3c691625af3ad1fdbae9b3db42",
          // Empty by default so route tests can verify the unconfigured state.
          GEMINI_API_KEY: "",
          GCS_GATEWAY_SECRET: "",
          TEST_MIGRATIONS: await readD1Migrations(
            fileURLToPath(new URL("./migrations", import.meta.url)),
          ),
        },
      },
      wrangler: {
        configPath: "./wrangler.jsonc",
      },
    })),
  ],
  test: {
    fileParallelism: false,
    include: ["tests/worker/**/*.test.ts"],
    maxWorkers: 1,
    setupFiles: ["./tests/worker/apply-migrations.ts"],
  },
});
