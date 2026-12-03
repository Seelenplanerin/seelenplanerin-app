import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/security-media*.test.ts"], environment: "node", clearMocks: true, fileParallelism: false, pool: "forks", maxWorkers: 1, minWorkers: 1 },
});
