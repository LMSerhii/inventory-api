import request from 'supertest';
import {
  createSuperAdmin,
  createTestApp,
  login,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

describe('Rate limit', () => {
  let app: TestApp;
  let password: string;

  const postLogin = (body: object) =>
    request(app.getHttpServer()).post('/auth/login').send(body);

  const changePassword = (token: string, currentPassword: string) =>
    request(app.getHttpServer())
      .post('/auth/change-password')
      .auth(token, { type: 'bearer' })
      .send({ currentPassword, newPassword: 'correct horse battery' });

  beforeEach(async () => {
    app = await createTestApp([], { rateLimit: true });
    password = await createSuperAdmin(app);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app?.close();
  });

  it('refuses the sixth login in a minute, whatever the result of the first five', async () => {
    const correct = { email: superAdminEmail, password };
    await postLogin(correct).expect(200);
    await postLogin(correct).expect(200);
    await postLogin({ ...correct, password: 'wrong' }).expect(401);
    await postLogin({ ...correct, password: 'wrong' }).expect(401);
    await postLogin({}).expect(400);

    await postLogin(correct).expect(429);
  });

  it('counts password changes separately from logins and leaves other endpoints unlimited', async () => {
    const token = await login(app, superAdminEmail, password);
    for (let attempt = 1; attempt <= 5; attempt++) {
      await changePassword(token, 'wrong').expect(400);
    }
    await changePassword(token, password).expect(429);

    await postLogin({ email: superAdminEmail, password }).expect(200);
    for (let attempt = 1; attempt <= 6; attempt++) {
      await request(app.getHttpServer())
        .get('/auth/me')
        .auth(token, { type: 'bearer' })
        .expect(200);
      await request(app.getHttpServer()).get('/health').expect(200);
    }
  });

  it('allows five attempts again after a minute, even if one was refused meanwhile', async () => {
    // Only the clock is fake: the database connection needs real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.now();
    const correct = { email: superAdminEmail, password };
    for (let attempt = 1; attempt <= 5; attempt++) {
      await postLogin(correct).expect(200);
    }
    vi.setSystemTime(start + 59_000);
    await postLogin(correct).expect(429);

    vi.setSystemTime(start + 60_000);
    for (let attempt = 1; attempt <= 5; attempt++) {
      await postLogin(correct).expect(200);
    }
    await postLogin(correct).expect(429);
  });

  it('counts each IP address separately', async () => {
    // Lets the test choose the client address with a header.
    app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');
    const loginFrom = (ip: string) =>
      postLogin({ email: superAdminEmail, password }).set(
        'X-Forwarded-For',
        ip,
      );
    for (let attempt = 1; attempt <= 5; attempt++) {
      await loginFrom('203.0.113.1').expect(200);
    }
    await loginFrom('203.0.113.1').expect(429);
    await loginFrom('203.0.113.2').expect(200);
  });
});
