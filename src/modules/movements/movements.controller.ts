import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentSession } from '../auth/current-session.decorator.js';
import { newMovementSchema, type NewMovement } from './movement.schema.js';
import { MovementsService } from './movements.service.js';

@Controller('movements')
export class MovementsController {
  constructor(private readonly movements: MovementsService) {}

  @Post()
  record(
    @CurrentSession() { employee }: CurrentSession,
    @Body({ schema: newMovementSchema }) body: NewMovement,
  ) {
    return this.movements.record(employee, body);
  }

  @Get(':id')
  get(
    // Any UUID that PostgreSQL accepts; other text would make the query fail.
    @Param('id', { schema: z.guid() }) id: string,
  ) {
    return this.movements.find(id);
  }
}
