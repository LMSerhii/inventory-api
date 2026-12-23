import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    globalSetup: 'test/migrate.ts',
    // The files share one database, and each starts by emptying it.
    fileParallelism: false,
    env: {
      // Never taken from DATABASE_URL, so that tests do not touch the development database.
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ||
        'postgresql://inventory:inventory@localhost:5434/inventory_test',
    },
  },
});
