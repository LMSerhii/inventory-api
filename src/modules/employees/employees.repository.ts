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

  findById(id: string) {
    return this.prisma.employee.findUniqueOrThrow({ where: { id } });
  }

  /**
   * Also ends the Employee's sessions, except `keepSessionId`.
   * Changes nothing and returns false if `where` no longer matches.
   */
  replacePassword(
    where: { id: string; passwordHash?: string },
    data: { passwordHash: string; temporaryPasswordExpiresAt: Date | null },
    keepSessionId?: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.employee.updateMany({ where, data });
      if (count === 0) return false;
      await tx.session.deleteMany({
        where: { employeeId: where.id, id: { not: keepSessionId } },
      });
      return true;
    });
  }

  findSuperAdmin() {
    return this.prisma.employee.findFirst({ where: { role: 'SUPER_ADMIN' } });
  }
}
