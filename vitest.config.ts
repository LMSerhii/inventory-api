import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    env: {
      // Fixed here so that tests never touch the development database.
      DATABASE_URL:
        'postgresql://inventory:inventory@localhost:5434/inventory_test',
    },
  },
});
