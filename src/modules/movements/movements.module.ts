import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { MovementsController } from './movements.controller.js';
import { MovementsRepository } from './movements.repository.js';
import { MovementsService } from './movements.service.js';
import { ProductHistoryController } from './product-history.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [MovementsController, ProductHistoryController],
  providers: [MovementsService, MovementsRepository],
})
export class MovementsModule {}
