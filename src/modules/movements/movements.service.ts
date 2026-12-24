import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Employee } from '../../generated/prisma/client.js';
import type { HistoryQuery, NewMovement } from './movement.schema.js';
import {
  MovementsRepository,
  type LockedProduct,
  type PublicMovement,
} from './movements.repository.js';

const historyPageSize = 50;

/** A Decimal would become a string in JSON. */
const withNumericQuantities = (movement: PublicMovement) => ({
  ...movement,
  lines: movement.lines.map((line) => ({
    ...line,
    quantity: line.quantity.toNumber(),
  })),
});

/** Throws if the Products, as they are now, do not allow the Movement. */
function assertCanRecord(
  { type, lines }: NewMovement,
  products: LockedProduct[],
) {
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const shortIds: string[] = [];
  for (const { productId, quantity } of lines) {
    const product = productsById.get(productId);
    if (!product) throw new NotFoundException('Unknown Product');
    if (product.archivedAt) {
      throw new ConflictException('An Archived Product cannot be moved');
    }
    if (product.unit === 'PIECE' && !Number.isInteger(quantity)) {
      throw new BadRequestException('Pieces must be whole');
    }
    if (type === 'ISSUE' && product.balance.lt(quantity)) {
      shortIds.push(productId);
    }
  }
  if (shortIds.length > 0) {
    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      message: 'The Balance is too low',
      productIds: shortIds,
    });
  }
}

@Injectable()
export class MovementsService {
  constructor(private readonly movements: MovementsRepository) {}

  async find(id: string) {
    const movement = await this.movements.findById(id);
    if (!movement) throw new NotFoundException('Unknown Movement');
    return withNumericQuantities(movement);
  }

  async history(productId: string, query: HistoryQuery) {
    const { cursor } = query;
    const after = cursor
      ? await this.movements.findInHistory(productId, cursor)
      : null;
    const lines = await this.movements.findHistory(
      productId,
      query,
      after,
      // One more than a page, to know whether there is a next one.
      historyPageSize + 1,
    );
    // Before the cursor, because no cursor is valid for an unknown Product.
    if (!lines) throw new NotFoundException('Unknown Product');
    if (cursor && !after) throw new BadRequestException('Invalid cursor');
    const page = lines.slice(0, historyPageSize);
    return {
      movements: page.map(({ movement, quantity }) => ({
        ...movement,
        quantity: quantity.toNumber(),
      })),
      nextCursor:
        lines.length > page.length ? page[page.length - 1].movement.id : null,
    };
  }

  async record(author: Pick<Employee, 'id' | 'role'>, input: NewMovement) {
    if (input.reason === 'CORRECTION' && author.role === 'STAFF') {
      throw new ForbiddenException('Staff cannot record a Correction');
    }
    return withNumericQuantities(
      await this.movements.record(author.id, input, (products) =>
        assertCanRecord(input, products),
      ),
    );
  }
}
