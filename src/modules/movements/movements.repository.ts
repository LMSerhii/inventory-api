import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma, Product } from '../../generated/prisma/client.js';
import type { NewMovement } from './movement.schema.js';

/** What the API shows about a Movement. */
const publicFields = {
  id: true,
  type: true,
  reason: true,
  comment: true,
  createdAt: true,
  author: { select: { id: true, name: true } },
  lines: {
    select: {
      product: { select: { id: true, name: true, sku: true, unit: true } },
      quantity: true,
    },
    orderBy: [{ product: { name: 'asc' } }, { product: { sku: 'asc' } }],
  },
} satisfies Prisma.MovementSelect;

export type PublicMovement = Prisma.MovementGetPayload<{
  select: typeof publicFields;
}>;

export type LockedProduct = Pick<
  Product,
  'id' | 'unit' | 'balance' | 'archivedAt'
>;

@Injectable()
export class MovementsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.movement.findUnique({
      where: { id },
      select: publicFields,
    });
  }

  /**
   * Saves the Movement and changes the Balances, or does neither if `check` throws.
   * `check` gets the Products that exist, locked: they cannot change until the Movement is saved.
   */
  record(
    authorId: string,
    { lines, ...movement }: NewMovement,
    check: (products: LockedProduct[]) => void,
  ): Promise<PublicMovement> {
    return this.prisma.$transaction(async (tx) => {
      // Always in the same order, so that parallel Movements do not deadlock.
      const products = await tx.$queryRaw<LockedProduct[]>`
        SELECT "id", "unit", "balance", "archivedAt" FROM "Product"
        WHERE "id" = ANY(${lines.map(({ productId }) => productId)}::uuid[])
        ORDER BY "id" FOR UPDATE`;
      check(products);
      const recorded = await tx.movement.create({
        data: { ...movement, authorId, lines: { createMany: { data: lines } } },
        select: publicFields,
      });
      const direction = movement.type === 'RECEIPT' ? 1 : -1;
      await tx.$executeRaw`
        UPDATE "Product" SET "balance" = "balance" + ${direction}::int * "quantity"
        FROM "MovementLine"
        WHERE "movementId" = ${recorded.id}::uuid AND "productId" = "Product"."id"`;
      return recorded;
    });
  }
}
