import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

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

  findAll() {
    return this.prisma.product.findMany({
      select: publicFields,
      orderBy: [{ name: 'asc' }, { sku: 'asc' }],
    });
  }
}
