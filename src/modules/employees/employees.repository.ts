import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** What the API shows about an Employee. */
const publicFields = {
  id: true,
  email: true,
  name: true,
  role: true,
  disabledAt: true,
} satisfies Prisma.EmployeeSelect;

@Injectable()
export class EmployeesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.EmployeeCreateInput) {
    return this.prisma.employee.create({ data, select: publicFields });
  }

  findAll() {
    return this.prisma.employee.findMany({
      select: publicFields,
      orderBy: { createdAt: 'asc' },
    });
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
