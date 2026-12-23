import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { EmployeesService } from '../src/modules/employees/employees.service.js';

export type TestApp = INestApplication<App>;

export const superAdminEmail = 'owner@shop.test';

/** Starts the application on an empty database, without the rate limit unless it is asked for. */
export async function createTestApp(
  controllers: Type[] = [],
  { rateLimit = false } = {},
): Promise<TestApp> {
  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers,
  });
  if (!rateLimit) {
    builder.overrideGuard(ThrottlerGuard).useValue({ canActivate: () => true });
  }
  const module = await builder.compile();
  const app = module.createNestApplication<TestApp>();
  await app.init();
  // Sessions are deleted with their Employee.
  await app.get(PrismaService).employee.deleteMany();
  return app;
}

/** Returns the password, which is the Super Admin's own: every endpoint accepts their token. */
export async function createSuperAdmin(app: TestApp): Promise<string> {
  const password = await createSuperAdminWithTemporaryPassword(app);
  await makePasswordOwn(app, superAdminEmail);
  return password;
}

/** Turns an Employee's Temporary Password into their own, without requests. */
export async function makePasswordOwn(app: TestApp, email: string) {
  await app.get(PrismaService).employee.update({
    where: { email },
    data: { temporaryPasswordExpiresAt: null },
  });
}

/** Returns the Temporary Password. */
export function createSuperAdminWithTemporaryPassword(
  app: TestApp,
): Promise<string> {
  return app
    .get(EmployeesService)
    .createSuperAdmin({ email: superAdminEmail, name: 'Olena' });
}

export async function login(
  app: TestApp,
  email: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password })
    .expect(200);
  return response.body.token;
}
