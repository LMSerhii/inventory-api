import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

@Injectable()
export class SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.SessionUncheckedCreateInput) {
    await this.prisma.session.create({ data });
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
