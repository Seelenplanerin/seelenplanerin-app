import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/security-database.test.ts'], environment: 'node', fileParallelism: false, maxWorkers: 1, minWorkers: 1, env: { DATABASE_URL: '', DRIZZLE_DATABASE_URL: '', NODE_ENV: 'test' } } });
