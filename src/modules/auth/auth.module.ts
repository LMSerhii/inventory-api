import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from '../../database/database.module.js';
import { EmployeesModule } from '../employees/employees.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { SessionsRepository } from './sessions.repository.js';

@Module({
  imports: [DatabaseModule, EmployeesModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsRepository,
    // Registered here, the guard protects the endpoints of every module.
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
