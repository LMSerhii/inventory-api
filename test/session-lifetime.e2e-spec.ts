import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import { hashPassword } from '../src/modules/employees/password.js';
import { createTestApp, login, type TestApp } from './test-app.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const password = 'a password of their own';

describe('Session lifetime', () => {
  let app: TestApp;

  const createEmployee = async (email: string) => {
    await app.get(PrismaService).employee.create({
      data: {
        email,
        name: 'Olena',
        role: 'STAFF',
        passwordHash: await hashPassword(password),
      },
    });
  };

  const me = (token: string) =>
    request(app.getHttpServer())
      .get('/auth/me')
      .auth(token, { type: 'bearer' });

  const logout = (path: string, token: string) =>
    request(app.getHttpServer()).post(path).auth(token, { type: 'bearer' });

  /** Moves the dates of all sessions back, as if the time had passed. A negative time moves them forward. */
  const passTime = (ms: number) =>
    app.get(PrismaService).$executeRaw`
      UPDATE "Session" SET
        "createdAt" = "createdAt" - ${ms / 1000} * interval '1 second',
        "expiresAt" = "expiresAt" - ${ms / 1000} * interval '1 second'`;

  beforeAll(async () => {
    app = await createTestApp();
    // One listening server, so that parallel requests do not each start and stop it.
    await app.listen(0);
    await createEmployee('olena@shop.test');
    await createEmployee('taras@shop.test');
  });

  afterEach(async () => {
    await app.get(PrismaService).session.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('extends the session to 7 days from a request', async () => {
    const token = await login(app, 'olena@shop.test', password);
    await passTime(6 * DAY);
    await me(token).expect(200);
    await passTime(7 * DAY - MINUTE);
    await me(token).expect(200);
  });

  it('ends a session that was not used for 7 days', async () => {
    const token = await login(app, 'olena@shop.test', password);
    await passTime(6 * DAY);
    await me(token).expect(200);
    await passTime(7 * DAY);
    await me(token).expect(401);
  });

  it('ends a session in constant use 30 days after login', async () => {
    const token = await login(app, 'olena@shop.test', password);
    for (let day = 5; day < 30; day += 5) {
      await passTime(5 * DAY);
      await me(token).expect(200);
    }
    await passTime(5 * DAY - 2 * HOUR);
    await me(token).expect(200);
    await passTime(2 * HOUR);
    await me(token).expect(401);
  });

  it('does not extend the session again within an hour', async () => {
    const token = await login(app, 'olena@shop.test', password);
    await passTime(50 * MINUTE);
    await me(token).expect(200);
    // The request above did not move the expiry, so it still counts from login.
    await passTime(7 * DAY - 50 * MINUTE);
    await me(token).expect(401);
  });

  it('ends all sessions of only this Employee on logout from all devices', async () => {
    const phone = await login(app, 'olena@shop.test', password);
    const laptop = await login(app, 'olena@shop.test', password);
    const other = await login(app, 'taras@shop.test', password);

    await logout('/auth/logout-all', phone).expect(204);

    await me(phone).expect(401);
    await me(laptop).expect(401);
    await me(other).expect(200);
  });

  it('protects logout from all devices', async () => {
    await request(app.getHttpServer()).post('/auth/logout-all').expect(401);
  });

  it('deletes only the expired sessions of the Employee at login', async () => {
    const expired = await login(app, 'olena@shop.test', password);
    const otherExpired = await login(app, 'taras@shop.test', password);
    await passTime(4 * DAY);
    const active = await login(app, 'olena@shop.test', password);
    await passTime(4 * DAY);

    await login(app, 'olena@shop.test', password);

    // Turned back to a time when all of them were active, only a deleted session is rejected.
    await passTime(-4 * DAY);
    await me(expired).expect(401);
    await me(otherExpired).expect(200);
    await me(active).expect(200);
  });

  it.each(['/auth/logout', '/auth/logout-all'])(
    'does not fail or revive the session when %s races with other requests',
    async (path) => {
      const token = await login(app, 'olena@shop.test', password);
      await passTime(DAY);

      const [ended, ...others] = await Promise.all([
        logout(path, token),
        ...Array.from({ length: 10 }, () => me(token)),
      ]);

      expect(ended.status).toBe(204);
      for (const { status } of others) expect([200, 401]).toContain(status);
      await me(token).expect(401);
    },
  );

  it('accepts parallel requests that extend the same session', async () => {
    const token = await login(app, 'olena@shop.test', password);
    await passTime(DAY);
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => me(token)),
    );
    expect(responses.map(({ status }) => status)).toEqual(Array(10).fill(200));
  });
});
