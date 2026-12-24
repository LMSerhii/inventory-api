import { z } from 'zod';

const textSchema = z
  .string()
  .trim()
  .min(1)
  // PostgreSQL cannot store it.
  .refine((text) => !text.includes('\0'), 'Must not contain NUL characters');

export const newProductSchema = z.object({
  name: textSchema.max(200),
  sku: textSchema.toUpperCase().max(50),
  unit: z.enum(['PIECE', 'KILOGRAM', 'LITRE', 'METRE']),
});

export type NewProduct = z.infer<typeof newProductSchema>;

export const productChangesSchema = newProductSchema.partial();

export type ProductChanges = z.infer<typeof productChangesSchema>;
