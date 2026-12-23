import { z } from 'zod';

const databaseUrlError = 'is not set. See .env.example.';

export const envSchema = z.object({
  DATABASE_URL: z.string(databaseUrlError).min(1, databaseUrlError),
  // An empty value in .env means "use the default"; plain coercion reads it as 0.
  PORT: z.preprocess(
    (value) => value || undefined,
    z.coerce.number().int().min(1).max(65535).default(3000),
  ),
});

export type Env = z.infer<typeof envSchema>;
