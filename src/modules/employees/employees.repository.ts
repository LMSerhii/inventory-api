import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

@Injectable()
export class EmployeesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.EmployeeCreateInput) {
    return this.prisma.employee.create({ data });
  }

  findByEmail(email: string) {
    return this.prisma.employee.findUnique({ where: { email } });
  }

  findSuperAdmin() {
    return this.prisma.employee.findFirst({ where: { role: 'SUPER_ADMIN' } });
  }
}
