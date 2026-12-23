import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

if (existsSync('.env')) process.loadEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  // Empty when unset: `prisma generate` runs on install and needs no database.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
