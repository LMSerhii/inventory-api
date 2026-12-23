import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  createSuperAdmin,
  createTestApp,
  login,
  makePasswordOwn,
  raceOnEmployee,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

interface Person {
  id: string;
  email: string;
  password: string;
  token: string;
}

const actions = ['reset-password', 'disable', 'enable'];

describe('Managing existing Employees', () => {
  let app: TestApp;
  let superAdmin: Person;

  const get = (path: string, token: string) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const act = (actor: Person, id: string, action: string) =>
    request(app.getHttpServer())
      .post(`/employees/${id}/${action}`)
      .auth(actor.token, { type: 'bearer' });
  const setRole = (actor: Person, id: string, role?: string) =>
    request(app.getHttpServer())
      .patch(`/employees/${id}/role`)
      .auth(actor.token, { type: 'bearer' })
      .send({ role });
  const postLogin = ({ email, password }: Person) =>
    request(app.getHttpServer()).post('/auth/login').send({ email, password });

  /** Creates an Employee with their own password and logs them in. */
  const hire = async (role: string, name = role): Promise<Person> => {
    const email = `${name.toLowerCase()}@shop.test`;
    const { body } = await request(app.getHttpServer())
      .post('/employees')
      .auth(superAdmin.token, { type: 'bearer' })
      .send({ email, name, role })
      .expect(201);
    await makePasswordOwn(app, email);
    const password = body.temporaryPassword;
    const token = await login(app, email, password);
    return { id: body.id, email, password, token };
  };

  beforeEach(async () => {
    app = await createTestApp();
    const password = await createSuperAdmin(app);
    const token = await login(app, superAdminEmail, password);
    const { body } = await get('/auth/me', token).expect(200);
    superAdmin = { id: body.id, email: superAdminEmail, password, token };
  });

  afterEach(async () => {
    await app?.close();
  });

  it('resets a password to a new Temporary Password and ends all sessions', async () => {
    const staff = await hire('STAFF');
    const otherToken = await login(app, staff.email, staff.password);

    const { body } = await act(superAdmin, staff.id, 'reset-password').expect(
      200,
    );
    expect(body).toEqual({ temporaryPassword: expect.any(String) });

    await get('/auth/me', staff.token).expect(401);
    await get('/auth/me', otherToken).expect(401);
    await postLogin(staff).expect(401);
    const token = await login(app, staff.email, body.temporaryPassword);
    // The new password is temporary.
    await get('/auth/me', token).expect(403);
  });

  it('disables an Employee at once, keeps the record and enables them with their previous password', async () => {
    const staff = await hire('STAFF');
    const shown = {
      id: staff.id,
      email: staff.email,
      name: 'STAFF',
      role: 'STAFF',
    };

    const disabled = await act(superAdmin, staff.id, 'disable').expect(200);
    expect(disabled.body).toEqual({ ...shown, disabledAt: expect.any(String) });
    await get('/auth/me', staff.token).expect(401);
    await postLogin(staff).expect(401);
    const { body: everyone } = await get('/employees', superAdmin.token);
    expect(everyone).toContainEqual(disabled.body);

    const enabled = await act(superAdmin, staff.id, 'enable').expect(200);
    expect(enabled.body).toEqual({ ...shown, disabledAt: null });
    // The sessions from before do not come back.
    await get('/auth/me', staff.token).expect(401);
    await get('/auth/me', await login(app, staff.email, staff.password)).expect(
      200,
    );
  });

  it('keeps the first date when an Employee is disabled again', async () => {
    const staff = await hire('STAFF');
    const { body } = await act(superAdmin, staff.id, 'disable').expect(200);
    await act(superAdmin, staff.id, 'disable').expect(200, body);
  });

  it('leaves no session from a login that runs in parallel with disabling', async () => {
    const staff = await hire('STAFF');
    const [disabled, ...logins] = await Promise.all([
      act(superAdmin, staff.id, 'disable'),
      ...Array.from({ length: 12 }, () => postLogin(staff)),
    ]);
    expect(disabled.status).toBe(200);
    await act(superAdmin, staff.id, 'enable').expect(200);
    for (const { body } of logins) {
      await get('/auth/me', body.token ?? 'none').expect(401);
    }
  });

  it('keeps the previous password when an Employee is disabled during a password change', async () => {
    const staff = await hire('STAFF');
    const [disabled, change] = await raceOnEmployee(
      app,
      staff.id,
      act(superAdmin, staff.id, 'disable'),
      request(app.getHttpServer())
        .post('/auth/change-password')
        .auth(staff.token, { type: 'bearer' })
        .send({
          currentPassword: staff.password,
          newPassword: 'correct horse battery',
        }),
    );
    expect(disabled.status).toBe(200);
    expect(change.status).toBe(400);
    await act(superAdmin, staff.id, 'enable').expect(200);
    await postLogin(staff).expect(200);
  });

  it('applies a new Role from the next request, without a new login', async () => {
    const staff = await hire('STAFF');
    await get('/employees', staff.token).expect(403);
    for (const role of ['MANAGER', 'STAFF', 'ADMIN']) {
      const { body } = await setRole(superAdmin, staff.id, role).expect(200);
      expect(body).toEqual({
        id: staff.id,
        email: staff.email,
        name: 'STAFF',
        role,
        disabledAt: null,
      });
    }
    await get('/employees', staff.token).expect(200);
  });

  it.each([undefined, 'SUPER_ADMIN', 'OWNER'])(
    'refuses to assign the Role %s',
    async (role) => {
      const staff = await hire('STAFF');
      await setRole(superAdmin, staff.id, role).expect(400);
    },
  );

  it('lets the Super Admin act on an Admin, a Manager and Staff', async () => {
    for (const role of ['ADMIN', 'MANAGER', 'STAFF']) {
      const { id } = await hire(role);
      for (const action of actions) {
        await act(superAdmin, id, action).expect(200);
      }
    }
  });

  it('lets an Admin act on a Manager and Staff only, and change no Role', async () => {
    const admin = await hire('ADMIN');
    const otherAdmin = await hire('ADMIN', 'other');
    for (const role of ['MANAGER', 'STAFF']) {
      const { id } = await hire(role);
      for (const action of actions) await act(admin, id, action).expect(200);
      await setRole(admin, id, 'STAFF').expect(403);
    }
    for (const { id } of [otherAdmin, superAdmin, admin]) {
      for (const action of actions) await act(admin, id, action).expect(403);
      await setRole(admin, id, 'STAFF').expect(403);
    }
    for (const { token } of [otherAdmin, superAdmin, admin]) {
      await get('/employees', token).expect(200);
    }
  });

  it('does not let the Super Admin act on themselves', async () => {
    for (const action of actions) {
      await act(superAdmin, superAdmin.id, action).expect(403);
    }
    await setRole(superAdmin, superAdmin.id, 'ADMIN').expect(403);
    await get('/employees', superAdmin.token).expect(200);
  });

  it.each(['MANAGER', 'STAFF'])(
    'refuses a %s on every endpoint',
    async (role) => {
      const actor = await hire(role);
      const { id } = await hire('STAFF', 'target');
      for (const action of actions) await act(actor, id, action).expect(403);
      await setRole(actor, id, 'STAFF').expect(403);
    },
  );

  it.each([
    [404, randomUUID()],
    [400, 'not-a-uuid'],
  ])('returns %i for the id %s', async (status, id) => {
    for (const action of actions) {
      await act(superAdmin, id, action).expect(status);
    }
    await setRole(superAdmin, id, 'STAFF').expect(status);
  });

  it('does not let an Admin reset the password of a Manager who becomes an Admin meanwhile', async () => {
    const admin = await hire('ADMIN');
    const manager = await hire('MANAGER');
    // The reset hashes a password between its check and its write; the promotion is faster.
    const [reset, promotion] = await Promise.all([
      act(admin, manager.id, 'reset-password'),
      setRole(superAdmin, manager.id, 'ADMIN'),
    ]);
    expect(promotion.status).toBe(200);
    expect(reset.status).toBe(403);
    await get('/employees', manager.token).expect(200);
    await postLogin(manager).expect(200);
  });
});
