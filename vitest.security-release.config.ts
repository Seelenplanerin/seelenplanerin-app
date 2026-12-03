import { defineConfig } from "vitest/config";

export default defineConfig({
  // POSIX-only security suite: /dev/null is a device, never a .env directory.
  // Vite 5 supports envDir:string (not envDir:false); no project .env is read.
  envDir: "/dev/null",
  test: {
    include: ["tests/security-release-migration.test.ts", "tests/security-tidb-maintenance-migration.test.ts"],
    environment: "node",
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
    cache: false,
    testTimeout: 15_000,
    env: { DATABASE_URL: "", DRIZZLE_DATABASE_URL: "", NODE_ENV: "test" },
  },
});
