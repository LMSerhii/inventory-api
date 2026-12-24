import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { MovementsController } from './movements.controller.js';
import { MovementsRepository } from './movements.repository.js';
import { MovementsService } from './movements.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [MovementsController],
  providers: [MovementsService, MovementsRepository],
})
export class MovementsModule {}
