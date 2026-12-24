import request from 'supertest';
import {
  createSuperAdmin,
  createTestApp,
  hireEmployee,
  login,
  superAdminEmail,
  type TestApp,
} from './test-app.js';

describe('Products', () => {
  let app: TestApp;
  let superAdmin: string;

  const create = (token: string, body?: object) =>
    request(app.getHttpServer())
      .post('/products')
      .auth(token, { type: 'bearer' })
      .send(body);
  const list = (token: string) =>
    request(app.getHttpServer())
      .get('/products')
      .auth(token, { type: 'bearer' });

  const newProduct = (fields: object = {}) => ({
    name: 'Coffee',
    sku: 'CF-1',
    unit: 'KILOGRAM',
    ...fields,
  });

  beforeEach(async () => {
    app = await createTestApp();
    const password = await createSuperAdmin(app);
    superAdmin = await login(app, superAdminEmail, password);
  });

  afterEach(async () => {
    await app?.close();
  });

  it('creates a Product with a Balance of 0, a trimmed name and an upper-case SKU', async () => {
    const { body } = await create(superAdmin, {
      name: ' Coffee ',
      sku: ' cf-1 ',
      unit: 'KILOGRAM',
    }).expect(201);
    expect(body).toEqual({
      id: expect.any(String),
      name: 'Coffee',
      sku: 'CF-1',
      unit: 'KILOGRAM',
      balance: 0,
      archivedAt: null,
    });
    await list(superAdmin).expect(200, [body]);
  });

  it('lets an Admin and a Manager create a Product, but not Staff, and shows the list to all', async () => {
    const tokens: string[] = [];
    for (const role of ['ADMIN', 'MANAGER', 'STAFF']) {
      const { token } = await hireEmployee(app, superAdmin, role);
      tokens.push(token);
      await create(token, newProduct({ sku: role })).expect(
        role === 'STAFF' ? 403 : 201,
      );
    }
    for (const token of tokens) {
      const { body } = await list(token).expect(200);
      expect(body.map(({ sku }: { sku: string }) => sku)).toEqual([
        'ADMIN',
        'MANAGER',
      ]);
    }
  });

  it('requires a valid token on both endpoints', async () => {
    await create('unknown', newProduct()).expect(401);
    await list('unknown').expect(401);
    await request(app.getHttpServer()).post('/products').expect(401);
    await request(app.getHttpServer()).get('/products').expect(401);
  });

  it('refuses a SKU that is already in use, whatever its case', async () => {
    await create(superAdmin, newProduct({ sku: 'AB-1' })).expect(201);
    await create(superAdmin, newProduct({ sku: 'ab-1' })).expect(409);
  });

  it('creates only one Product from parallel requests with the same SKU', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => create(superAdmin, newProduct())),
    );
    expect(
      responses.map(({ status }) => status).toSorted((a, b) => a - b),
    ).toEqual([201, 409, 409, 409, 409]);
  });

  it('orders the list alphabetically by name, then by SKU', async () => {
    for (const [name, sku] of [
      ['Яблука', '1'],
      ['tea', '2'],
      ['Їжа', '3'],
      ['Sugar', '5'],
      ['Sugar', '4'],
      ['Zucchini', '6'],
    ]) {
      await create(superAdmin, newProduct({ name, sku })).expect(201);
    }
    const { body } = await list(superAdmin).expect(200);
    expect(
      body.map(({ name, sku }: { name: string; sku: string }) => [name, sku]),
    ).toEqual([
      ['Sugar', '4'],
      ['Sugar', '5'],
      ['tea', '2'],
      ['Zucchini', '6'],
      ['Їжа', '3'],
      ['Яблука', '1'],
    ]);
  });

  it('accepts every Unit and values up to the limits', async () => {
    for (const unit of ['PIECE', 'KILOGRAM', 'LITRE', 'METRE']) {
      await create(superAdmin, newProduct({ sku: unit, unit })).expect(201);
    }
    await create(
      superAdmin,
      newProduct({ name: 'a'.repeat(200), sku: 'a'.repeat(50) }),
    ).expect(201);
  });

  it.each([
    ['no body', undefined],
    ['no name', newProduct({ name: undefined })],
    ['a blank name', newProduct({ name: ' ' })],
    ['a name of 201 characters', newProduct({ name: 'a'.repeat(201) })],
    ['a NUL character in the name', newProduct({ name: 'Cof\0fee' })],
    ['no SKU', newProduct({ sku: undefined })],
    ['a blank SKU', newProduct({ sku: ' ' })],
    ['a SKU of 51 characters', newProduct({ sku: 'a'.repeat(51) })],
    // The upper case of ß is SS.
    ['a SKU too long in upper case', newProduct({ sku: 'ß'.repeat(26) })],
    ['a NUL character in the SKU', newProduct({ sku: 'CF\0-1' })],
    ['no Unit', newProduct({ unit: undefined })],
    ['an unknown Unit', newProduct({ unit: 'BOX' })],
    ['a Unit in lower case', newProduct({ unit: 'piece' })],
  ])('refuses input with %s', async (_, body) => {
    await create(superAdmin, body).expect(400);
  });
});
