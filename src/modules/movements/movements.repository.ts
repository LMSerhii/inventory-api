import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  Movement,
  Prisma,
  Product,
} from '../../generated/prisma/client.js';
import type { HistoryQuery, NewMovement } from './movement.schema.js';

/** What the API shows about a Movement, both alone and in the history of a Product. */
const commonFields = {
  id: true,
  type: true,
  reason: true,
  comment: true,
  createdAt: true,
  author: { select: { id: true, name: true } },
} satisfies Prisma.MovementSelect;

/** What the API shows about a whole Movement. */
const publicFields = {
  ...commonFields,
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

  /** Finds a Movement in the history of a Product. */
  findInHistory(productId: string, id: string) {
    return this.prisma.movement.findUnique({
      where: { id, lines: { some: { productId } } },
      select: { id: true, createdAt: true },
    });
  }

  /**
   * Returns at most `take` records, newest first, that come after the Movement `after`,
   * or null if the Product does not exist.
   */
  async findHistory(
    productId: string,
    { type, reason }: HistoryQuery,
    after: Pick<Movement, 'id' | 'createdAt'> | null,
    take: number,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        movementLines: {
          where: {
            movement: {
              type,
              reason,
              // Movements of the same time are ordered by their id.
              ...(after && {
                OR: [
                  { createdAt: { lt: after.createdAt } },
                  { createdAt: after.createdAt, id: { lt: after.id } },
                ],
              }),
            },
          },
          take,
          select: { quantity: true, movement: { select: commonFields } },
          orderBy: [
            { movement: { createdAt: 'desc' } },
            { movementId: 'desc' },
          ],
        },
      },
    });
    return product && product.movementLines;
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
