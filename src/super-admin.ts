import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { AppModule } from './app.module.js';
import { newEmployeeSchema } from './modules/employees/employee.schema.js';
import { EmployeesService } from './modules/employees/employees.service.js';

const USAGE = 'Usage: pnpm super-admin create <email> <name>';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [command, email, name, ...rest] = process.argv.slice(2);
if (command !== 'create' || !email || !name || rest.length > 0) fail(USAGE);

const input = newEmployeeSchema.safeParse({ email, name });
if (!input.success) fail(z.prettifyError(input.error));

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
try {
  const password = await app.get(EmployeesService).createSuperAdmin(input.data);
  console.log(`Created the Super Admin ${input.data.email}.`);
  console.log(`Temporary Password, shown only once: ${password}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await app.close();
}
