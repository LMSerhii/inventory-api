import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import { EmployeesService } from '../src/modules/employees/employees.service.js';
import {
  createSuperAdmin,
  createTestApp,
  login,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

@Controller('unmarked')
class UnmarkedController {
  @Get()
  get() {
    return 'reached';
  }
}

describe('Authentication', () => {
  let app: TestApp;
  let password: string;

  const postLogin = (body?: object) =>
    request(app.getHttpServer()).post('/auth/login').send(body);
  const get = (path: string, token: string) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });

  const setDisabledAt = (disabledAt: Date | null) =>
    app.get(PrismaService).employee.updateMany({ data: { disabledAt } });

  beforeAll(async () => {
    app = await createTestApp([UnmarkedController]);
    password = await createSuperAdmin(app);
  });

  afterEach(async () => {
    await setDisabledAt(null);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('protects an endpoint without the public marker', async () => {
    await request(app.getHttpServer()).get('/unmarked').expect(401);
    const token = await login(app, superAdminEmail, password);
    await get('/unmarked', token).expect(200, 'reached');
  });

  it('ignores the case of the email', async () => {
    await login(app, superAdminEmail.toUpperCase(), password);
  });

  it.each([
    undefined,
    {},
    { email: superAdminEmail },
    { password: 'secret' },
    { email: 'owner', password: 'secret' },
    { email: superAdminEmail, password: '' },
    { email: superAdminEmail, password: 123 },
  ])('rejects the login input %j', async (body) => {
    await postLogin(body).expect(400);
  });

  it('gives the same response to every failed login', async () => {
    const wrongPassword = await postLogin({
      email: superAdminEmail,
      password: 'wrong',
    }).expect(401);
    const unknownEmail = await postLogin({
      email: 'nobody@shop.test',
      password,
    }).expect(401);
    await setDisabledAt(new Date());
    const disabled = await postLogin({
      email: superAdminEmail,
      password,
    }).expect(401);

    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(disabled.body).toEqual(wrongPassword.body);
  });

  it('shows the Employee their own details', async () => {
    const token = await login(app, superAdminEmail, password);
    const { body } = await get('/auth/me', token).expect(200);
    expect(body).toEqual({
      id: expect.any(String),
      email: superAdminEmail,
      name: 'Olena',
      role: 'SUPER_ADMIN',
    });
  });

  it('ends only the current session on logout', async () => {
    const phone = await login(app, superAdminEmail, password);
    const laptop = await login(app, superAdminEmail, password);

    await request(app.getHttpServer())
      .post('/auth/logout')
      .auth(phone, { type: 'bearer' })
      .expect(204);

    await get('/auth/me', phone).expect(401);
    await get('/auth/me', laptop).expect(200);
  });

  it('rejects an unknown token', async () => {
    await get('/auth/me', 'unknown').expect(401);
  });

  it('rejects a token that is not sent as a bearer token', async () => {
    const token = await login(app, superAdminEmail, password);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', token)
      .expect(401);
  });

  it('rejects an expired token', async () => {
    const token = await login(app, superAdminEmail, password);
    await app.get(PrismaService).session.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await get('/auth/me', token).expect(401);
  });

  it('rejects the token of a Disabled Employee', async () => {
    const token = await login(app, superAdminEmail, password);
    await setDisabledAt(new Date());
    await get('/auth/me', token).expect(401);
  });

  it('refuses to create a second Super Admin', async () => {
    await expect(
      app
        .get(EmployeesService)
        .createSuperAdmin({ email: 'second@shop.test', name: 'Second' }),
    ).rejects.toThrow('A Super Admin already exists.');
    await login(app, superAdminEmail, password);
  });
});
