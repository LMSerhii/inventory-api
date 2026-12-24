import { Controller, Get, INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request, { type Test as TestRequest } from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { EmployeesService } from '../src/modules/employees/employees.service.js';

export type TestApp = INestApplication<App>;

export interface Person {
  id: string;
  email: string;
  password: string;
  token: string;
}

export const superAdminEmail = 'super-admin@shop.test';

/** An endpoint without any marker, to test what applies by default. */
@Controller('unmarked')
export class UnmarkedController {
  @Get()
  get() {
    return 'reached';
  }
}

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
  const prisma = app.get(PrismaService);
  // Lines are deleted with their Movement.
  await prisma.movement.deleteMany();
  await prisma.product.deleteMany();
  // Sessions are deleted with their Employee.
  await prisma.employee.deleteMany();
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

/** Creates an Employee with their own password and logs them in. */
export async function hireEmployee(
  app: TestApp,
  superAdminToken: string,
  role: string,
  name = role,
): Promise<Person> {
  const email = `${name.toLowerCase()}@shop.test`;
  const { body } = await request(app.getHttpServer())
    .post('/employees')
    .auth(superAdminToken, { type: 'bearer' })
    .send({ email, name, role })
    .expect(201);
  await makePasswordOwn(app, email);
  const password = body.temporaryPassword;
  const token = await login(app, email, password);
  return { id: body.id, email, password, token };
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

/**
 * Sends two requests that both write to one row. Each reads the row before either writes,
 * and `first` writes before `second`: a lock on the row holds their writes back in that order.
 */
export async function raceOnRow(
  app: TestApp,
  table: 'Employee' | 'Product',
  id: string,
  first: TestRequest,
  second: TestRequest,
): Promise<request.Response[]> {
  const prisma = app.get(PrismaService);
  const sent: Promise<request.Response>[] = [];
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}::uuid FOR UPDATE`;
    for (const test of [first, second]) {
      // `then` sends the request.
      sent.push(test.then((response) => response));
      await vi.waitFor(async () => {
        const waiting = await prisma.$queryRaw`
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(waiting).toHaveLength(sent.length);
      }, 3000);
    }
  });
  return Promise.all(sent);
}
