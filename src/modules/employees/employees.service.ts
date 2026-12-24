import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Role } from '../../generated/prisma/client.js';
import type { NewEmployee } from './employee.schema.js';
import { EmployeesRepository } from './employees.repository.js';
import {
  createTemporaryPassword,
  hashPassword,
  verifyPassword,
} from './password.js';

// Checked when there is no Employee, so that the response takes as long as for a wrong password.
const unusedPasswordHash = await hashPassword('');

// Nobody manages the Super Admin through the API.
const managedRoles: Record<Role, Role[]> = {
  SUPER_ADMIN: ['ADMIN', 'MANAGER', 'STAFF'],
  ADMIN: ['MANAGER', 'STAFF'],
  MANAGER: [],
  STAFF: [],
};

function assertCanManage(actorRole: Role, targetRole: Role) {
  if (!managedRoles[actorRole].includes(targetRole)) {
    throw new ForbiddenException();
  }
}

/** Selects the Employee only while the actor may manage them. */
const managedBy = (actorRole: Role, id: string) => ({
  id,
  role: { in: managedRoles[actorRole] },
});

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

  list() {
    return this.employees.findAll();
  }

  /** Returns the Employee with the Temporary Password. */
  async create(actorRole: Role, input: NewEmployee & { role: Role }) {
    assertCanManage(actorRole, input.role);
    const { password, stored } = await createTemporaryPassword();
    try {
      const employee = await this.employees.create({ ...input, ...stored });
      return { ...employee, temporaryPassword: password };
    } catch (error) {
      // The email is the only unique value here that can repeat.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('The email is already in use');
      }
      throw error;
    }
  }

  /** Also ends the Employee's sessions. Returns the Temporary Password. */
  async resetPassword(actorRole: Role, id: string): Promise<string> {
    await this.findManaged(actorRole, id);
    const { password, stored } = await createTemporaryPassword();
    const replaced = await this.employees.replacePassword(
      managedBy(actorRole, id),
      stored,
    );
    if (!replaced) throw new ForbiddenException();
    return password;
  }

  /** Also ends the Employee's sessions. */
  async disable(actorRole: Role, id: string) {
    const employee = await this.findManaged(actorRole, id);
    // Keeps the date on which access was withdrawn.
    if (employee.disabledAt) return employee;
    const disabled = await this.employees.disable(managedBy(actorRole, id));
    if (!disabled) throw new ForbiddenException();
    return disabled;
  }

  /** The Employee keeps their previous password. */
  enable(actorRole: Role, id: string) {
    return this.update(actorRole, id, { disabledAt: null });
  }

  async changeRole(actorRole: Role, id: string, role: Role) {
    assertCanManage(actorRole, role);
    return this.update(actorRole, id, { role });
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
    // So is disabledAt: enabling must give back the password from before the disabling.
    return this.employees.replacePassword(
      { id, passwordHash, disabledAt: null },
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

  private async update(
    actorRole: Role,
    id: string,
    data: { disabledAt: null } | { role: Role },
  ) {
    await this.findManaged(actorRole, id);
    const updated = await this.employees.update(managedBy(actorRole, id), data);
    if (!updated) throw new ForbiddenException();
    return updated;
  }

  private async findManaged(actorRole: Role, id: string) {
    const employee = await this.employees.findPublicById(id);
    if (!employee) throw new NotFoundException('Unknown Employee');
    assertCanManage(actorRole, employee.role);
    return employee;
  }
}
