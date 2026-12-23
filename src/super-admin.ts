import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { AppModule } from './app.module.js';
import { newEmployeeSchema } from './modules/employees/employee.schema.js';
import { EmployeesService } from './modules/employees/employees.service.js';

const USAGE = `Usage:
  pnpm super-admin create <email> <name>
  pnpm super-admin reset-password`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseNewEmployee([email, name, ...rest]: string[]) {
  if (!email || !name || rest.length > 0) fail(USAGE);
  const input = newEmployeeSchema.safeParse({ email, name });
  if (!input.success) fail(z.prettifyError(input.error));
  return input.data;
}

const [command, ...args] = process.argv.slice(2);
const isReset = command === 'reset-password' && args.length === 0;
if (!isReset && command !== 'create') fail(USAGE);
// Checked before the application starts.
const newEmployee = isReset ? undefined : parseNewEmployee(args);

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
try {
  const employees = app.get(EmployeesService);
  const password = newEmployee
    ? await employees.createSuperAdmin(newEmployee)
    : await employees.resetSuperAdminPassword();
  console.log(
    newEmployee
      ? `Created the Super Admin ${newEmployee.email}.`
      : 'Reset the password of the Super Admin and ended their sessions.',
  );
  console.log(`Temporary Password, shown only once: ${password}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await app.close();
}
