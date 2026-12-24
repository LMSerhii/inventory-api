import { z } from 'zod';
import { MovementType, Reason } from '../../generated/prisma/enums.js';

const lineSchema = z.object({
  // Any UUID that PostgreSQL accepts. In lower case, as PostgreSQL returns it.
  productId: z.guid().toLowerCase(),
  quantity: z
    .number()
    .positive()
    .max(1_000_000)
    // Rounding to 3 places gives the same number only if it had no more of them.
    .refine(
      (quantity) => Number(quantity.toFixed(3)) === quantity,
      'Must have at most 3 decimal places',
    ),
});

const commonFields = {
  comment: z
    .string()
    .trim()
    .max(500)
    // PostgreSQL cannot store it.
    .refine((text) => !text.includes('\0'), 'Must not contain NUL characters')
    .default('')
    .transform((text) => text || null),
  lines: z
    .array(lineSchema)
    .min(1)
    .max(100)
    .refine(
      (lines) =>
        new Set(lines.map(({ productId }) => productId)).size === lines.length,
      'Must not repeat a Product',
    ),
};

export const newMovementSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('RECEIPT'),
      reason: z.enum(['DELIVERY', 'RETURN', 'CORRECTION']),
      ...commonFields,
    }),
    z.object({
      type: z.literal('ISSUE'),
      reason: z.enum(['SALE', 'WRITE_OFF', 'CORRECTION']),
      ...commonFields,
    }),
  ])
  .refine(({ reason, comment }) => reason !== 'CORRECTION' || comment, {
    path: ['comment'],
    message: 'A Correction must have a comment',
  });

export type NewMovement = z.infer<typeof newMovementSchema>;

export const historyQuerySchema = z.object({
  type: z.enum(MovementType).optional(),
  reason: z.enum(Reason).optional(),
  // The id of the last Movement on the previous page.
  cursor: z.guid().optional(),
});

export type HistoryQuery = z.infer<typeof historyQuerySchema>;
