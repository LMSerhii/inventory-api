import { z } from 'zod';
import { Unit } from '../../generated/prisma/enums.js';

const textSchema = z
  .string()
  .trim()
  .min(1)
  // PostgreSQL cannot store it.
  .refine((text) => !text.includes('\0'), 'Must not contain NUL characters');

export const newProductSchema = z.object({
  name: textSchema.max(200),
  sku: textSchema.toUpperCase().max(50),
  unit: z.enum(Unit),
});

export type NewProduct = z.infer<typeof newProductSchema>;

export const productChangesSchema = newProductSchema.partial();

export type ProductChanges = z.infer<typeof productChangesSchema>;
