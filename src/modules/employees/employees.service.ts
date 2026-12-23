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

  /** Returns nothing if the Employee is unknown or disabled, or the password is wrong. */
  async findByCredentials(email: string, password: string) {
    const employee = await this.employees.findByEmail(email);
    const passwordMatches = await verifyPassword(
      password,
      employee?.passwordHash ?? unusedPasswordHash,
    );
    if (employee && passwordMatches && !employee.disabledAt) return employee;
  }
}
