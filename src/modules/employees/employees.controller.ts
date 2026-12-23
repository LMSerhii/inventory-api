import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentSession } from '../auth/current-session.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { assignableRoleSchema, newEmployeeSchema } from './employee.schema.js';
import { EmployeesService } from './employees.service.js';

const createEmployeeSchema = newEmployeeSchema.extend({
  role: assignableRoleSchema,
});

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
}
