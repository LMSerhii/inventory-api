import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { EmployeesService } from '../src/modules/employees/employees.service.js';

export type TestApp = INestApplication<App>;

export const superAdminEmail = 'owner@shop.test';

/** Starts the application on an empty database. */
export async function createTestApp(
  controllers: Type[] = [],
): Promise<TestApp> {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  }).compile();
  const app = module.createNestApplication<TestApp>();
  await app.init();
  // Sessions are deleted with their Employee.
  await app.get(PrismaService).employee.deleteMany();
  return app;
}

/** Returns the Temporary Password. */
export function createSuperAdmin(app: TestApp): Promise<string> {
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
