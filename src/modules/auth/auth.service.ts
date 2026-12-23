import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { EmployeesService } from '../employees/employees.service.js';
import { SessionsRepository } from './sessions.repository.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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
    if (!employee) {
      throw new UnauthorizedException('Wrong email or password');
    }
    const token = randomBytes(32).toString('base64url');
    await this.sessions.create({
      employeeId: employee.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    return token;
  }

  /** Returns nothing if the token gives no access. */
  findSession(token: string) {
    return this.sessions.findActive(hashToken(token));
  }

  async logout(sessionId: string) {
    await this.sessions.delete(sessionId);
  }
}
