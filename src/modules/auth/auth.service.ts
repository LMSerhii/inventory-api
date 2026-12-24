import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { EmployeesService } from '../employees/employees.service.js';
import type { CurrentSession } from './current-session.decorator.js';
import { SessionsRepository } from './sessions.repository.js';

const HOUR_MS = 60 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * HOUR_MS;
const SESSION_MAX_AGE_MS = 30 * 24 * HOUR_MS;

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly employees: EmployeesService,
    private readonly sessions: SessionsRepository,
  ) {}

  /** Returns the token of a new session. */
  async login(email: string, password: string): Promise<string> {
    const employee = await this.employees.findByCredentials(email, password);
    const token = randomBytes(32).toString('base64url');
    const created =
      employee &&
      (await this.sessions.create(
        {
          employeeId: employee.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
        employee.passwordHash,
      ));
    if (!created) throw new UnauthorizedException('Wrong email or password');
    await this.sessions.deleteExpired(employee.id);
    return token;
  }

  /** Returns nothing if the token gives no access. */
  async findSession(token: string) {
    const session = await this.sessions.findActive(hashToken(token));
    if (!session) return null;

    const expiresAt = new Date(
      Math.min(
        Date.now() + SESSION_TTL_MS,
        session.createdAt.getTime() + SESSION_MAX_AGE_MS,
      ),
    );
    // Writes at most once an hour per session.
    if (expiresAt.getTime() - session.expiresAt.getTime() >= HOUR_MS) {
      await this.sessions.extend(session, expiresAt);
    }
    return session;
  }

  /** Ends the Employee's other sessions. */
  async changePassword(
    session: CurrentSession,
    currentPassword: string,
    newPassword: string,
  ) {
    const changed = await this.employees.changePassword(
      session.employee.id,
      currentPassword,
      newPassword,
      session.id,
    );
    // Not 401: the token is still valid, so the client must not log in again.
    if (!changed) throw new BadRequestException('Wrong current password');
  }

  async logout(sessionId: string) {
    await this.sessions.delete(sessionId);
  }

  async logoutAll(employeeId: string) {
    await this.sessions.deleteAll(employeeId);
  }
}
