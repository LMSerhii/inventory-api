import { execSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

export default function migrate({ config }: TestProject) {
  const { DATABASE_URL = '' } = config.env;
  // Tests delete all data, so a wrong TEST_DATABASE_URL must fail here.
  if (new URL(DATABASE_URL).pathname !== '/inventory_test') {
    throw new Error('TEST_DATABASE_URL must name the database inventory_test.');
  }
  execSync('pnpm exec prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
