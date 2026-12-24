import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { NewProduct, ProductChanges } from './product.schema.js';
import {
  ProductsRepository,
  type PublicProduct,
} from './products.repository.js';

/** A Decimal would become a string in JSON. */
const withNumericBalance = (product: PublicProduct) => ({
  ...product,
  balance: product.balance.toNumber(),
});

/** Turns the database's refusal of a repeated SKU, or a lost race for one, into a 409. */
async function refuseUsedSku<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    // The SKU is the only unique value here that can repeat (P2002). Parallel changes that take
    // each other's SKU deadlock (P2034); each locks only its own Product, so nothing else does.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)
    ) {
      throw new ConflictException('The SKU is already in use');
    }
    throw error;
  }
}

@Injectable()
export class ProductsService {
  constructor(private readonly products: ProductsRepository) {}

  async list(archived: boolean) {
    return (await this.products.findAll(archived)).map(withNumericBalance);
  }

  async create(input: NewProduct) {
    return withNumericBalance(await refuseUsedSku(this.products.create(input)));
  }

  async update(id: string, changes: ProductChanges) {
    const product = await refuseUsedSku(
      this.products.update(id, changes, (hasMovements) => {
        if (hasMovements) {
          throw new ConflictException(
            'The Unit cannot change after the first Movement',
          );
        }
      }),
    );
    if (!product) throw new NotFoundException('Unknown Product');
    return withNumericBalance(product);
  }

  async archive(id: string) {
    const archived = await this.products.archive(id);
    if (archived) return withNumericBalance(archived);
    const product = await this.products.findById(id);
    if (!product) throw new NotFoundException('Unknown Product');
    // Keeps the date on which the Product was archived first.
    if (product.archivedAt) return withNumericBalance(product);
    throw new ConflictException('The Balance is not zero');
  }

  async restore(id: string) {
    const product = await this.products.restore(id);
    if (!product) throw new NotFoundException('Unknown Product');
    return withNumericBalance(product);
  }
}
