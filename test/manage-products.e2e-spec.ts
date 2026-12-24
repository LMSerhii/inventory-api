import request from 'supertest';
import {
  addProduct,
  createTestApp,
  deadlockOnSkus,
  hireEmployee,
  hireTeam,
  raceOnRow,
  type Person,
  type TestApp,
  unknownId,
} from './test-app.js';

// The tests share the Employees and create their own Products.
describe('Managing Products', () => {
  let app: TestApp;
  let superAdmin: string;
  let manager: Person;
  let staff: Person;

  const send = (
    method: 'get' | 'post' | 'patch',
    path: string,
    token = manager.token,
  ) =>
    request(app.getHttpServer())[method](path).auth(token, { type: 'bearer' });
  const edit = (id: string, body?: object, token?: string) =>
    send('patch', `/products/${id}`, token).send(body);
  const archive = (id: string, token?: string) =>
    send('post', `/products/${id}/archive`, token);
  const restore = (id: string, token?: string) =>
    send('post', `/products/${id}/restore`, token);
  const record = (type: 'RECEIPT' | 'ISSUE', quantity: number, id: string) =>
    send('post', '/movements').send({
      type,
      reason: type === 'RECEIPT' ? 'DELIVERY' : 'SALE',
      lines: [{ productId: id, quantity }],
    });

  const createProduct = (fields?: object) =>
    addProduct(app, manager.token, fields);
  /** Returns the Product as the list shows it, or nothing if the list leaves it out. */
  const listed = async (id: string, query = '') => {
    const { body } = await send('get', `/products${query}`).expect(200);
    return body.find((product: { id: string }) => product.id === id);
  };

  beforeAll(async () => {
    app = await createTestApp();
    ({ superAdmin, manager, staff } = await hireTeam(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('changes any of the name, SKU and Unit, and leaves the rest', async () => {
    const product = await createProduct();
    const renamed = { ...product, name: 'Green tea' };
    await edit(product.id, { name: ' Green tea ' }).expect(200, renamed);
    const recoded = { ...renamed, sku: 'GT-1' };
    await edit(product.id, { sku: ' gt-1 ' }).expect(200, recoded);
    const all = { name: 'Black tea', sku: 'BT-1', unit: 'PIECE' };
    const changed = { ...product, ...all };
    // Only a Movement changes the Balance.
    await edit(product.id, { ...all, balance: 5 }).expect(200, changed);
    await edit(product.id, {}).expect(200, changed);
    expect(await listed(product.id)).toEqual(changed);
  });

  it('refuses invalid changes', async () => {
    const product = await createProduct();
    const inputs = [
      undefined,
      { name: ' ' },
      { name: null },
      { name: 'a'.repeat(201) },
      { name: 'a\0b' },
      { sku: ' ' },
      { sku: 'a'.repeat(51) },
      { sku: 'a\0b' },
      { unit: 'BOX' },
      // One invalid value refuses the whole change.
      { name: 'Tea', unit: 'piece' },
    ];
    for (const body of inputs) {
      const { status } = await edit(product.id, body);
      expect(status, JSON.stringify(body)).toBe(400);
    }
    expect(await listed(product.id)).toEqual(product);
  });

  it('refuses a SKU of another Product, but accepts its own', async () => {
    const other = await createProduct({ sku: 'TAKEN-1' });
    const product = await createProduct();
    await edit(product.id, { name: 'Tea', sku: 'taken-1' }).expect(409);
    expect(await listed(product.id)).toEqual(product);
    await edit(product.id, { sku: product.sku.toLowerCase() }).expect(200);

    await archive(other.id).expect(200);
    await edit(product.id, { sku: 'TAKEN-1' }).expect(409);
    await send('post', '/products')
      .send({ name: 'Tea', sku: 'TAKEN-1', unit: 'PIECE' })
      .expect(409);
  });

  it('never fails with 500 when parallel changes of SKUs deadlock', async () => {
    const first = await createProduct();
    const second = await createProduct();
    const responses = await deadlockOnSkus(
      app,
      'HELD-1',
      second.sku,
      edit(first.id, { sku: 'HELD-1' }),
      edit(second.id, { sku: first.sku }),
    );
    // PostgreSQL chooses the loser, so a request can also succeed.
    for (const { status } of responses) expect([200, 409]).toContain(status);
  });

  it('fixes the Unit after the first Movement', async () => {
    const { id, name } = await createProduct();
    await edit(id, { unit: 'LITRE' }).expect(200);
    await record('RECEIPT', 2, id).expect(201);
    await record('ISSUE', 2, id).expect(201);
    // The Balance is 0 again, but the history is in litres.
    await edit(id, { name: 'Milk', unit: 'PIECE' }).expect(409);
    expect(await listed(id)).toMatchObject({ name });
    const { body } = await edit(id, { name: 'Milk', unit: 'LITRE' }).expect(
      200,
    );
    expect(body).toMatchObject({ name: 'Milk', unit: 'LITRE' });
  });

  it('archives a Product, keeps the first date and restores it', async () => {
    const product = await createProduct();
    const { body: archived } = await archive(product.id).expect(200);
    expect(archived).toEqual({ ...product, archivedAt: expect.any(String) });
    expect(Date.parse(archived.archivedAt)).not.toBeNaN();
    await archive(product.id).expect(200, archived);
    expect(await listed(product.id)).toBeUndefined();
    expect(await listed(product.id, '?archived=false')).toBeUndefined();
    expect(await listed(product.id, '?archived=true')).toEqual(archived);

    await restore(product.id).expect(200, product);
    await restore(product.id).expect(200, product);
    expect(await listed(product.id)).toEqual(product);
    expect(await listed(product.id, '?archived=true')).toBeUndefined();
    await record('RECEIPT', 1, product.id).expect(201);
  });

  it('refuses an unknown value of the archived filter', async () => {
    for (const value of ['', 'yes', 'TRUE']) {
      await send('get', `/products?archived=${value}`).expect(400);
    }
  });

  it('archives a Product only while its Balance is zero', async () => {
    const { id } = await createProduct();
    await record('RECEIPT', 0.001, id).expect(201);
    await archive(id).expect(409);
    expect(await listed(id)).toMatchObject({ archivedAt: null });
    await record('ISSUE', 0.001, id).expect(201);
    await archive(id).expect(200);
  });

  it('refuses a whole Movement that includes an Archived Product', async () => {
    const active = await createProduct();
    const archived = await createProduct();
    await archive(archived.id).expect(200);
    await send('post', '/movements')
      .send({
        type: 'RECEIPT',
        reason: 'DELIVERY',
        lines: [active, archived].map(({ id }) => ({
          productId: id,
          quantity: 1,
        })),
      })
      .expect(409);
    for (const { id } of [active, archived]) {
      await send('get', `/products/${id}/movements`).expect(200, {
        movements: [],
        nextCursor: null,
      });
    }
    expect(await listed(active.id)).toMatchObject({ balance: 0 });
    expect(await listed(archived.id, '?archived=true')).toMatchObject({
      balance: 0,
    });
  });

  it('renames an Archived Product and still shows its Movements', async () => {
    const { id } = await createProduct();
    const { body: movement } = await record('RECEIPT', 1, id).expect(201);
    await record('ISSUE', 1, id).expect(201);
    const { body: archived } = await archive(id).expect(200);
    await edit(id, { name: 'Old tea' }).expect(200, {
      ...archived,
      name: 'Old tea',
    });
    const { body } = await send('get', `/movements/${movement.id}`).expect(200);
    expect(body.lines).toMatchObject([
      { product: { id, name: 'Old tea' }, quantity: 1 },
    ]);
  });

  it('refuses a Movement that loses the race against archiving', async () => {
    const { id } = await createProduct();
    const [archiving, movement] = await raceOnRow(
      app,
      'Product',
      id,
      archive(id),
      record('RECEIPT', 1, id),
    );
    expect([archiving.status, movement.status]).toEqual([200, 409]);
    expect(await listed(id, '?archived=true')).toMatchObject({ balance: 0 });
  });

  it('refuses archiving that loses the race against a Movement', async () => {
    const { id } = await createProduct();
    const [movement, archiving] = await raceOnRow(
      app,
      'Product',
      id,
      record('RECEIPT', 1, id),
      archive(id),
    );
    expect([movement.status, archiving.status]).toEqual([201, 409]);
    expect(await listed(id)).toMatchObject({ balance: 1, archivedAt: null });
  });

  it('refuses a fraction that loses the race against a change to pieces', async () => {
    const { id } = await createProduct();
    const [change, movement] = await raceOnRow(
      app,
      'Product',
      id,
      edit(id, { unit: 'PIECE' }),
      record('RECEIPT', 0.5, id),
    );
    expect([change.status, movement.status]).toEqual([200, 400]);
    expect(await listed(id)).toMatchObject({ unit: 'PIECE', balance: 0 });
  });

  it('refuses a change of the Unit that loses the race against the first Movement', async () => {
    const { id } = await createProduct();
    const [movement, change] = await raceOnRow(
      app,
      'Product',
      id,
      record('RECEIPT', 0.5, id),
      edit(id, { unit: 'PIECE' }),
    );
    expect([movement.status, change.status]).toEqual([201, 409]);
    expect(await listed(id)).toMatchObject({ unit: 'KILOGRAM', balance: 0.5 });
  });

  it('lets the Super Admin, an Admin and a Manager manage Products, but not Staff', async () => {
    const { id } = await createProduct();
    const admin = await hireEmployee(app, superAdmin, 'ADMIN');
    for (const [token, status] of [
      [superAdmin, 200],
      [admin.token, 200],
      [manager.token, 200],
      [staff.token, 403],
    ] as const) {
      await edit(id, { name: 'Tea' }, token).expect(status);
      await archive(id, token).expect(status);
      await restore(id, token).expect(status);
    }
  });

  it('returns 404 for an unknown Product, 400 for a bad id and 401 without a valid token', async () => {
    const { id } = await createProduct();
    for (const [target, token, status] of [
      [unknownId, manager.token, 404],
      ['1', manager.token, 400],
      [id, 'unknown', 401],
    ] as const) {
      await edit(target, { name: 'Tea', unit: 'PIECE' }, token).expect(status);
      await archive(target, token).expect(status);
      await restore(target, token).expect(status);
    }
  });
});
