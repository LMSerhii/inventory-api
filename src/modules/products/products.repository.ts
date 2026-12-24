import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma, Product } from '../../generated/prisma/client.js';
import type { ProductChanges } from './product.schema.js';

/** What the API shows about a Product. */
const publicFields = {
  id: true,
  name: true,
  sku: true,
  unit: true,
  balance: true,
  archivedAt: true,
} satisfies Prisma.ProductSelect;

export type PublicProduct = Prisma.ProductGetPayload<{
  select: typeof publicFields;
}>;

@Injectable()
export class ProductsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.ProductCreateInput) {
    return this.prisma.product.create({ data, select: publicFields });
  }

  findById(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      select: publicFields,
    });
  }

  /** Finds either only Archived Products or only the others. */
  findAll(archived: boolean) {
    return this.prisma.product.findMany({
      where: { archivedAt: archived ? { not: null } : null },
      select: publicFields,
      orderBy: [{ name: 'asc' }, { sku: 'asc' }],
    });
  }

  /**
   * Returns nothing if there is no such Product. Changes nothing if `checkNewUnit` throws.
   * `checkNewUnit` is called only for a different Unit, and learns whether the Product has Movements.
   */
  update(
    id: string,
    changes: ProductChanges,
    checkNewUnit: (hasMovements: boolean) => void,
  ): Promise<PublicProduct | undefined> {
    return this.prisma.$transaction(async (tx) => {
      // Recording a Movement takes the same lock, so none can appear after the check.
      const [product] = await tx.$queryRaw<Pick<Product, 'unit'>[]>`
        SELECT "unit" FROM "Product" WHERE "id" = ${id}::uuid FOR UPDATE`;
      if (!product) return;
      if (changes.unit && changes.unit !== product.unit) {
        const line = await tx.movementLine.findFirst({
          where: { productId: id },
        });
        checkNewUnit(line !== null);
      }
      return tx.product.update({
        where: { id },
        data: changes,
        select: publicFields,
      });
    });
  }

  /** Changes nothing and returns nothing unless the Product is active and its Balance is zero. */
  async archive(id: string) {
    // The Balance is a condition, so that a parallel Movement cannot leave stock behind.
    const [product] = await this.prisma.product.updateManyAndReturn({
      where: { id, archivedAt: null, balance: 0 },
      data: { archivedAt: new Date() },
      select: publicFields,
    });
    return product;
  }

  /** Returns nothing if there is no such Product. */
  async restore(id: string) {
    const [product] = await this.prisma.product.updateManyAndReturn({
      where: { id },
      data: { archivedAt: null },
      select: publicFields,
    });
    return product;
  }
}
