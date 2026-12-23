import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from '../../database/database.module.js';
import { EmployeesModule } from '../employees/employees.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { SessionsRepository } from './sessions.repository.js';

@Module({
  imports: [
    DatabaseModule,
    EmployeesModule,
    // Applies only to endpoints with `@UseGuards(ThrottlerGuard)`; each has its own counter.
    // By default a refused attempt starts a new full minute of waiting; 0 turns that off.
    ThrottlerModule.forRoot([{ limit: 5, ttl: 60_000, blockDuration: 0 }]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsRepository,
    // Registered here, the guard protects the endpoints of every module.
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
