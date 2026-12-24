import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { NewProduct } from './product.schema.js';
import {
  ProductsRepository,
  type PublicProduct,
} from './products.repository.js';

/** A Decimal would become a string in JSON. */
const withNumericBalance = (product: PublicProduct) => ({
  ...product,
  balance: product.balance.toNumber(),
});

@Injectable()
export class ProductsService {
  constructor(private readonly products: ProductsRepository) {}

  async list() {
    return (await this.products.findAll()).map(withNumericBalance);
  }

  async create(input: NewProduct) {
    try {
      return withNumericBalance(await this.products.create(input));
    } catch (error) {
      // The SKU is the only unique value here that can repeat.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('The SKU is already in use');
      }
      throw error;
    }
  }
}
