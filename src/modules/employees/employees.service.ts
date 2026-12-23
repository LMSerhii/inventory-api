import { Injectable } from '@nestjs/common';
import type { NewEmployee } from './employee.schema.js';
import { EmployeesRepository } from './employees.repository.js';
import {
  createTemporaryPassword,
  hashPassword,
  verifyPassword,
} from './password.js';

// Checked when there is no Employee, so that the response takes as long as for a wrong password.
const unusedPasswordHash = await hashPassword('');

@Injectable()
export class EmployeesService {
  constructor(private readonly employees: EmployeesRepository) {}

  /** Returns the Temporary Password. */
  async createSuperAdmin({ email, name }: NewEmployee): Promise<string> {
    if (await this.employees.findSuperAdmin()) {
      throw new Error('A Super Admin already exists.');
    }
    const { password, stored } = await createTemporaryPassword();
    await this.employees.create({
      email,
      name,
      role: 'SUPER_ADMIN',
      ...stored,
    });
    return password;
  }

  /** Ends the Employee's other sessions. Returns false if the current password is wrong. */
  async changePassword(
    id: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId: string,
  ): Promise<boolean> {
    const { passwordHash } = await this.employees.findById(id);
    if (!(await verifyPassword(currentPassword, passwordHash))) return false;
    // The verified hash is a condition: a parallel change or reset must not be overwritten.
    return this.employees.replacePassword(
      { id, passwordHash },
      {
        passwordHash: await hashPassword(newPassword),
        temporaryPasswordExpiresAt: null,
      },
      currentSessionId,
    );
  }

  /** Ends the Super Admin's sessions. Returns the Temporary Password. */
  async resetSuperAdminPassword(): Promise<string> {
    const superAdmin = await this.employees.findSuperAdmin();
    if (!superAdmin) throw new Error('There is no Super Admin.');
    const { password, stored } = await createTemporaryPassword();
    await this.employees.replacePassword({ id: superAdmin.id }, stored);
    return password;
  }

  /** Returns nothing if the Employee is unknown or disabled, or the password is wrong or expired. */
  async findByCredentials(email: string, password: string) {
    const employee = await this.employees.findByEmail(email);
    const passwordMatches = await verifyPassword(
      password,
      employee?.passwordHash ?? unusedPasswordHash,
    );
    if (!employee || !passwordMatches || employee.disabledAt) return;
    const expiresAt = employee.temporaryPasswordExpiresAt;
    if (!expiresAt || expiresAt > new Date()) return employee;
  }
}
