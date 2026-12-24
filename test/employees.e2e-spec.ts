import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  createSuperAdmin,
  createTestApp,
  login,
  makePasswordOwn,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

describe('Employees', () => {
  let app: TestApp;
  let superAdmin: string;

  const create = (token: string, body?: object) =>
    request(app.getHttpServer())
      .post('/employees')
      .auth(token, { type: 'bearer' })
      .send(body);
  const list = (token: string) =>
    request(app.getHttpServer())
      .get('/employees')
      .auth(token, { type: 'bearer' });

  const newEmployee = (role: string, email = 'new@shop.test') => ({
    email,
    name: 'Ivan',
    role,
  });

  /** Creates an Employee with their own password and returns their token. */
  const loginAs = async (role: string) => {
    const email = `${role.toLowerCase()}@shop.test`;
    const { body } = await create(superAdmin, newEmployee(role, email));
    await makePasswordOwn(app, email);
    return login(app, email, body.temporaryPassword);
  };

  beforeEach(async () => {
    app = await createTestApp();
    const password = await createSuperAdmin(app);
    superAdmin = await login(app, superAdminEmail, password);
  });

  afterEach(async () => {
    await app?.close();
  });

  it('creates an Employee who logs in, changes the Temporary Password and uses the API', async () => {
    const { body } = await create(
      superAdmin,
      newEmployee('STAFF', 'Ivan@Shop.test'),
    ).expect(201);
    expect(body).toEqual({
      id: expect.any(String),
      email: 'ivan@shop.test',
      name: 'Ivan',
      role: 'STAFF',
      disabledAt: null,
      temporaryPassword: expect.any(String),
    });

    const token = await login(app, 'ivan@shop.test', body.temporaryPassword);
    const me = () =>
      request(app.getHttpServer())
        .get('/auth/me')
        .auth(token, { type: 'bearer' });
    await me().expect(403);
    await request(app.getHttpServer())
      .post('/auth/change-password')
      .auth(token, { type: 'bearer' })
      .send({
        currentPassword: body.temporaryPassword,
        newPassword: 'correct horse battery',
      })
      .expect(204);
    await me().expect(200, {
      id: body.id,
      email: 'ivan@shop.test',
      name: 'Ivan',
      role: 'STAFF',
    });
  });

  it('lets the Super Admin create an Admin, a Manager and Staff', async () => {
    for (const role of ['ADMIN', 'MANAGER', 'STAFF']) {
      const email = `${role}@shop.test`;
      await create(superAdmin, newEmployee(role, email)).expect(201);
    }
  });

  it('lets an Admin create a Manager and Staff, but not an Admin', async () => {
    const admin = await loginAs('ADMIN');
    await create(admin, newEmployee('ADMIN')).expect(403);
    await create(admin, newEmployee('MANAGER')).expect(201);
    await create(admin, newEmployee('STAFF', 'staff@shop.test')).expect(201);
  });

  it('lets nobody create a Super Admin', async () => {
    const admin = await loginAs('ADMIN');
    await create(superAdmin, newEmployee('SUPER_ADMIN')).expect(400);
    await create(admin, newEmployee('SUPER_ADMIN')).expect(400);
  });

  it.each(['MANAGER', 'STAFF'])(
    'refuses a %s on both endpoints',
    async (role) => {
      const token = await loginAs(role);
      await create(token, newEmployee('STAFF')).expect(403);
      // The Role is checked before the input.
      await create(token, {}).expect(403);
      await list(token).expect(403);
    },
  );

  it('refuses an Admin who has not changed their Temporary Password', async () => {
    const { body } = await create(superAdmin, newEmployee('ADMIN'));
    const token = await login(app, 'new@shop.test', body.temporaryPassword);
    await list(token).expect(403);
    await create(token, newEmployee('STAFF', 'staff@shop.test')).expect(403);
  });

  it('refuses an email that is already in use, whatever its case', async () => {
    await create(superAdmin, newEmployee('STAFF')).expect(201);
    await create(superAdmin, newEmployee('STAFF', 'NEW@shop.test')).expect(409);
  });

  it('creates only one Employee from parallel requests with the same email', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => create(superAdmin, newEmployee('STAFF'))),
    );
    expect(
      responses.map(({ status }) => status).toSorted((a, b) => a - b),
    ).toEqual([201, 409, 409, 409, 409]);
  });

  it.each([
    undefined,
    { name: 'Ivan', role: 'STAFF' },
    { email: 'new@shop.test', role: 'STAFF' },
    { email: 'new@shop.test', name: 'Ivan' },
    { email: 'not an email', name: 'Ivan', role: 'STAFF' },
    { email: 'new@shop.test', name: ' ', role: 'STAFF' },
    { email: 'new@shop.test', name: 'Ivan', role: 'OWNER' },
  ])('refuses the invalid input %j', async (body) => {
    await create(superAdmin, body).expect(400);
  });

  it('refuses a name with a NUL character, which PostgreSQL cannot store', async () => {
    await create(superAdmin, {
      ...newEmployee('STAFF'),
      name: 'Iv\0an',
    }).expect(400);
  });

  it('accepts an email of up to 254 characters', async () => {
    // Random, so that PostgreSQL cannot compress it to fit into the index.
    const huge = `${randomBytes(4000).toString('hex')}@shop.test`;
    await create(superAdmin, newEmployee('STAFF', huge)).expect(400);
    const email = (length: number) =>
      'a'.repeat(length - '@shop.test'.length) + '@shop.test';
    await create(superAdmin, newEmployee('STAFF', email(254))).expect(201);
    await create(superAdmin, newEmployee('STAFF', email(255))).expect(400);
  });

  it('accepts a name of up to 200 characters', async () => {
    const withName = (length: number) => ({
      ...newEmployee('STAFF'),
      name: 'a'.repeat(length),
    });
    await create(superAdmin, withName(201)).expect(400);
    await create(superAdmin, withName(200)).expect(201);
  });

  it('shows all Employees to the Super Admin and to an Admin', async () => {
    const admin = await loginAs('ADMIN');
    await create(admin, newEmployee('STAFF')).expect(201);
    const disabledAt = '2026-01-02T03:04:05.000Z';
    await app.get(PrismaService).employee.update({
      where: { email: 'new@shop.test' },
      data: { disabledAt },
    });

    const id = expect.any(String);
    // toEqual also shows that there are no other fields, such as a password hash.
    const everyone = [
      {
        id,
        email: superAdminEmail,
        name: 'Olena',
        role: 'SUPER_ADMIN',
        disabledAt: null,
      },
      {
        id,
        email: 'admin@shop.test',
        name: 'Ivan',
        role: 'ADMIN',
        disabledAt: null,
      },
      { id, email: 'new@shop.test', name: 'Ivan', role: 'STAFF', disabledAt },
    ];
    for (const token of [superAdmin, admin]) {
      const { body } = await list(token).expect(200);
      expect(body).toEqual(everyone);
    }
  });
});
