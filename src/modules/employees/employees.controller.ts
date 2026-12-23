import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentSession } from '../auth/current-session.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { assignableRoleSchema, newEmployeeSchema } from './employee.schema.js';
import { EmployeesService } from './employees.service.js';

const createEmployeeSchema = newEmployeeSchema.extend({
  role: assignableRoleSchema,
});

const changeRoleSchema = z.object({ role: assignableRoleSchema });

// Any UUID that PostgreSQL accepts; other text would make the query fail.
const idSchema = z.guid();

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Roles(['SUPER_ADMIN', 'ADMIN'])
  @Get()
  list() {
    return this.employees.list();
  }

  @Roles(['SUPER_ADMIN', 'ADMIN'])
  @Post()
  create(
    @CurrentSession() { employee }: CurrentSession,
    @Body({ schema: createEmployeeSchema })
    body: z.infer<typeof createEmployeeSchema>,
  ) {
    return this.employees.create(employee.role, body);
  }

  @Roles(['SUPER_ADMIN', 'ADMIN'])
  @Post(':id/reset-password')
  @HttpCode(200)
  async resetPassword(
    @CurrentSession() { employee }: CurrentSession,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return {
      temporaryPassword: await this.employees.resetPassword(employee.role, id),
    };
  }

  @Roles(['SUPER_ADMIN', 'ADMIN'])
  @Post(':id/disable')
  @HttpCode(200)
  disable(
    @CurrentSession() { employee }: CurrentSession,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.employees.disable(employee.role, id);
  }

  @Roles(['SUPER_ADMIN', 'ADMIN'])
  @Post(':id/enable')
  @HttpCode(200)
  enable(
    @CurrentSession() { employee }: CurrentSession,
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.employees.enable(employee.role, id);
  }

  @Roles(['SUPER_ADMIN'])
  @Patch(':id/role')
  changeRole(
    @CurrentSession() { employee }: CurrentSession,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: changeRoleSchema }) body: z.infer<typeof changeRoleSchema>,
  ) {
    return this.employees.changeRole(employee.role, id, body.role);
  }
}
