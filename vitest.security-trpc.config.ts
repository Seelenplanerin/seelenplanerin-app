import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/security-trpc*.test.ts"],
    environment: "node",
    isolate: true,
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
    testTimeout: 15000,
    env: { DATABASE_URL: "", NODE_ENV: "test" },
  },
});
