import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: { include: ['tests/ritual-*.test.{ts,tsx}', 'tests/daily-impulses*.test.{ts,tsx}', 'server/daily-impulses*.test.ts', 'tests/redesign-*.test.ts', 'tests/moon2027-*.test.ts', 'tests/security-trpc-*.test.ts', 'tests/security-rest-*.test.ts'], environment: 'node', maxWorkers: 2, minWorkers: 1 },
});
