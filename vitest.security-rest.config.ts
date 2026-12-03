import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/security-rest*.test.ts"], environment: "node", fileParallelism: false, pool: "forks", maxWorkers: 1, minWorkers: 1, env: { SECURITY_REST_TEST: "1", SEELENPLAN_PREVIEW: "0", DATABASE_URL: "", SMTP_HOST: "", SMTP_USER: "", SMTP_PASS: "", BUILT_IN_FORGE_API_KEY: "", BUILT_IN_FORGE_API_URL: "", ENABLE_DAILY_PUSH_CRON: "false" } },
});
