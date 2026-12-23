import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma, Role } from '../../generated/prisma/client.js';

/** What the API shows about an Employee. */
const publicFields = {
  id: true,
  email: true,
  name: true,
  role: true,
  disabledAt: true,
} satisfies Prisma.EmployeeSelect;

/** The Role is a condition, so that a parallel Role change cannot let a write through. */
type ManagedEmployee = { id: string; role: { in: Role[] } };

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

  findPublicById(id: string) {
    return this.prisma.employee.findUnique({
      where: { id },
      select: publicFields,
    });
  }

  /**
   * Also ends the Employee's sessions, except `keepSessionId`.
   * Changes nothing and returns false if `where` no longer matches.
   */
  replacePassword(
    where:
      | { id: string; passwordHash?: string; disabledAt?: null }
      | ManagedEmployee,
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

  /** Also ends the Employee's sessions. Changes nothing and returns nothing if `where` no longer matches. */
  disable(where: ManagedEmployee) {
    return this.prisma.$transaction(async (tx) => {
      const [employee] = await tx.employee.updateManyAndReturn({
        where,
        data: { disabledAt: new Date() },
        select: publicFields,
      });
      if (!employee) return;
      await tx.session.deleteMany({ where: { employeeId: where.id } });
      return employee;
    });
  }

  /** Changes nothing and returns nothing if `where` no longer matches. */
  async update(
    where: ManagedEmployee,
    data: { disabledAt: null } | { role: Role },
  ) {
    const [employee] = await this.prisma.employee.updateManyAndReturn({
      where,
      data,
      select: publicFields,
    });
    return employee;
  }

  findSuperAdmin() {
    return this.prisma.employee.findFirst({ where: { role: 'SUPER_ADMIN' } });
  }
}
