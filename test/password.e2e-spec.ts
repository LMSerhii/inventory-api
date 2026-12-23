import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import { EmployeesService } from '../src/modules/employees/employees.service.js';
import {
  createSuperAdminWithTemporaryPassword,
  createTestApp,
  login,
  makePasswordOwn,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

const ownPassword = 'correct horse battery';

@Controller('unmarked')
class UnmarkedController {
  @Get()
  get() {
    return 'reached';
  }
}

describe('Passwords', () => {
  let app: TestApp;
  let temporaryPassword: string;

  const get = (path: string, token: string) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });

  const changePassword = (token: string, body: object) =>
    request(app.getHttpServer())
      .post('/auth/change-password')
      .auth(token, { type: 'bearer' })
      .send(body);
  const postLogin = (password: string) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: superAdminEmail, password });

  beforeEach(async () => {
    app = await createTestApp([UnmarkedController]);
    temporaryPassword = await createSuperAdminWithTemporaryPassword(app);
  });

  afterEach(async () => {
    await app?.close();
  });

  it('allows only logout and a password change until a Temporary Password is changed', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);

    await get('/auth/me', token).expect(403);
    await get('/unmarked', token).expect(403);
    await request(app.getHttpServer())
      .post('/auth/logout-all')
      .auth(token, { type: 'bearer' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/auth/logout')
      .auth(token, { type: 'bearer' })
      .expect(204);
    await get('/auth/me', token).expect(401);
  });

  it('replaces the Temporary Password and ends the other sessions', async () => {
    const phone = await login(app, superAdminEmail, temporaryPassword);
    const laptop = await login(app, superAdminEmail, temporaryPassword);

    await changePassword(phone, {
      currentPassword: temporaryPassword,
      newPassword: ownPassword,
    }).expect(204);

    await get('/auth/me', phone).expect(200);
    await get('/unmarked', phone).expect(200, 'reached');
    await get('/auth/me', laptop).expect(401);
    await postLogin(temporaryPassword).expect(401);
    await login(app, superAdminEmail, ownPassword);
  });

  it('changes an own password', async () => {
    await makePasswordOwn(app, superAdminEmail);
    const token = await login(app, superAdminEmail, temporaryPassword);
    await changePassword(token, {
      currentPassword: temporaryPassword,
      newPassword: ownPassword,
    }).expect(204);
    await get('/auth/me', token).expect(200);
    await postLogin(temporaryPassword).expect(401);
  });

  it('refuses a login with an expired Temporary Password like a wrong password', async () => {
    const setExpiry = (msFromNow: number) =>
      app.get(PrismaService).employee.updateMany({
        data: { temporaryPasswordExpiresAt: new Date(Date.now() + msFromNow) },
      });
    const wrongPassword = await postLogin('wrong').expect(401);

    await setExpiry(-1000);
    const expired = await postLogin(temporaryPassword).expect(401);
    expect(expired.body).toEqual(wrongPassword.body);

    await setExpiry(60_000);
    await postLogin(temporaryPassword).expect(200);
  });

  it('issues a Temporary Password that is valid for 72 hours', async () => {
    const hour = 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 71 * hour);
      await postLogin(temporaryPassword).expect(200);
      vi.setSystemTime(Date.now() + 2 * hour);
      await postLogin(temporaryPassword).expect(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resets the password of the Super Admin and ends their sessions', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);
    await changePassword(token, {
      currentPassword: temporaryPassword,
      newPassword: ownPassword,
    }).expect(204);

    const newPassword = await app
      .get(EmployeesService)
      .resetSuperAdminPassword();

    await get('/auth/me', token).expect(401);
    await postLogin(ownPassword).expect(401);
    const newToken = await login(app, superAdminEmail, newPassword);
    await get('/auth/me', newToken).expect(403);
  });

  it('refuses a wrong current password', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);
    const otherToken = await login(app, superAdminEmail, temporaryPassword);
    await changePassword(token, {
      currentPassword: 'wrong',
      newPassword: ownPassword,
    }).expect(400);
    await postLogin(ownPassword).expect(401);
    await get('/auth/me', otherToken).expect(403);
  });

  it('accepts a new password of 12 to 128 characters', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);
    const change = (currentPassword: string, newPassword: unknown) =>
      changePassword(token, { currentPassword, newPassword });

    await change(temporaryPassword, undefined).expect(400);
    await change(temporaryPassword, 'a'.repeat(11)).expect(400);
    await change(temporaryPassword, 'a'.repeat(129)).expect(400);
    await change(temporaryPassword, 'a'.repeat(12)).expect(204);
    await change('a'.repeat(12), 'a'.repeat(128)).expect(204);
  });

  it('refuses the current password as the new one', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);
    await changePassword(token, {
      currentPassword: temporaryPassword,
      newPassword: temporaryPassword,
    }).expect(400);
  });

  it('lets only one of two parallel changes succeed', async () => {
    const tokens = [
      await login(app, superAdminEmail, temporaryPassword),
      await login(app, superAdminEmail, temporaryPassword),
    ];
    const responses = await Promise.all(
      tokens.map((token, i) =>
        changePassword(token, {
          currentPassword: temporaryPassword,
          newPassword: `${ownPassword} ${i}`,
        }),
      ),
    );
    expect(responses.filter(({ status }) => status === 204)).toHaveLength(1);
  });

  it('leaves no session from a login that runs in parallel with the change', async () => {
    const token = await login(app, superAdminEmail, temporaryPassword);
    const [change, ...logins] = await Promise.all([
      changePassword(token, {
        currentPassword: temporaryPassword,
        newPassword: ownPassword,
      }),
      ...Array.from({ length: 12 }, () => postLogin(temporaryPassword)),
    ]);
    expect(change.status).toBe(204);
    for (const { body } of logins) {
      await get('/auth/me', body.token ?? 'none').expect(401);
    }
  });
});
