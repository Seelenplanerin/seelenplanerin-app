import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

// Intentionally no dotenv, setupFiles, DB environment, server imports or historical tests.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: { include: ['tests/moon2027-*.test.ts'], environment: 'node' },
});
