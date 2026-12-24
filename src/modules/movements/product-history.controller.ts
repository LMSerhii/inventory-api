import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { historyQuerySchema, type HistoryQuery } from './movement.schema.js';
import { MovementsService } from './movements.service.js';

@Controller('products/:id/movements')
export class ProductHistoryController {
  constructor(private readonly movements: MovementsService) {}

  @Get()
  list(
    // Any UUID that PostgreSQL accepts; other text would make the query fail.
    @Param('id', { schema: z.guid() }) id: string,
    @Query({ schema: historyQuerySchema }) query: HistoryQuery,
  ) {
    return this.movements.history(id, query);
  }
}
