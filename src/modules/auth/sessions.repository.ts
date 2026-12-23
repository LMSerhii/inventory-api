import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates nothing and returns false if the password has changed since it was verified. */
  create(
    data: Prisma.SessionUncheckedCreateInput,
    passwordHash: string,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // Writes the same value to lock the row, so that a parallel password change
      // either is seen here or waits and then deletes this session.
      const { count } = await tx.employee.updateMany({
        where: { id: data.employeeId, passwordHash },
        data: { passwordHash },
      });
      if (count === 0) return false;
      await tx.session.create({ data });
      return true;
    });
  }

  /** Skips an expired session and a session of a Disabled Employee. */
  findActive(tokenHash: string) {
    return this.prisma.session.findUnique({
      where: {
        tokenHash,
        expiresAt: { gt: new Date() },
        employee: { disabledAt: null },
      },
      include: { employee: { omit: { passwordHash: true } } },
    });
  }

  // deleteMany does not fail if a parallel logout has already deleted the session.
  async delete(id: string) {
    await this.prisma.session.deleteMany({ where: { id } });
  }
}
