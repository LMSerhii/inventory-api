import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  createSuperAdmin,
  createTestApp,
  hireEmployee,
  login,
  superAdminEmail,
  type Person,
  type TestApp,
} from './test-app.js';

const unknownId = '00000000-0000-4000-8000-000000000000';

// The tests share the Employees and create their own Products.
describe('History of a Product', () => {
  let app: TestApp;
  let superAdmin: string;
  let manager: Person;
  let staff: Person;
  let productCount = 0;

  const post = (path: string, token: string, body?: object) =>
    request(app.getHttpServer())
      .post(path)
      .auth(token, { type: 'bearer' })
      .send(body);
  const history = (productId: string, query = {}, token = staff.token) =>
    request(app.getHttpServer())
      .get(`/products/${productId}/movements`)
      .query(query)
      .auth(token, { type: 'bearer' });

  const createProduct = async () => {
    const sku = `P-${++productCount}`;
    const { body } = await post('/products', manager.token, {
      name: sku,
      sku,
      unit: 'KILOGRAM',
    }).expect(201);
    return body.id as string;
  };
  /** Records a Delivery, unless `fields` say otherwise, and returns the Movement. */
  const record = async (
    quantities: Record<string, number>,
    fields: object = {},
    token = manager.token,
  ) => {
    const { body } = await post('/movements', token, {
      type: 'RECEIPT',
      reason: 'DELIVERY',
      lines: Object.entries(quantities).map(([productId, quantity]) => ({
        productId,
        quantity,
      })),
      ...fields,
    }).expect(201);
    return body;
  };

  const idsOf = (page: { movements: { id: string }[] }) =>
    page.movements.map(({ id }) => id);

  beforeAll(async () => {
    app = await createTestApp();
    const password = await createSuperAdmin(app);
    superAdmin = await login(app, superAdminEmail, password);
    manager = await hireEmployee(app, superAdmin, 'MANAGER');
    staff = await hireEmployee(app, superAdmin, 'STAFF');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('shows every Role the Movements of this Product only, newest first', async () => {
    const coffee = await createProduct();
    const tea = await createProduct();
    const delivery = await record({ [coffee]: 2.5, [tea]: 4 });
    await record({ [tea]: 1 });
    const sale = await record(
      { [coffee]: 0.125 },
      { type: 'ISSUE', reason: 'SALE', comment: 'Regular customer' },
      staff.token,
    );

    const page = {
      movements: [
        {
          id: sale.id,
          type: 'ISSUE',
          reason: 'SALE',
          comment: 'Regular customer',
          createdAt: sale.createdAt,
          author: { id: staff.id, name: 'STAFF' },
          quantity: 0.125,
        },
        {
          id: delivery.id,
          type: 'RECEIPT',
          reason: 'DELIVERY',
          comment: null,
          createdAt: delivery.createdAt,
          author: { id: manager.id, name: 'MANAGER' },
          quantity: 2.5,
        },
      ],
      nextCursor: null,
    };
    const admin = await hireEmployee(app, superAdmin, 'ADMIN');
    for (const token of [superAdmin, admin.token, manager.token, staff.token]) {
      await history(coffee, {}, token).expect(200, page);
    }
    const { body } = await history(tea).expect(200);
    expect(
      body.movements.map(({ quantity }: { quantity: number }) => quantity),
    ).toEqual([1, 4]);
  });

  it('returns an empty page without Movements, 404 for an unknown Product and 400 for an id that is not a UUID', async () => {
    await history(await createProduct()).expect(200, {
      movements: [],
      nextCursor: null,
    });
    await history(unknownId).expect(404);
    await history('1').expect(400);
  });

  it('requires a valid token', async () => {
    const productId = await createProduct();
    await history(productId, {}, 'unknown').expect(401);
    await request(app.getHttpServer())
      .get(`/products/${productId}/movements`)
      .expect(401);
  });

  it('keeps the author after they become a Disabled Employee', async () => {
    const author = await hireEmployee(app, superAdmin, 'STAFF', 'Taras');
    const productId = await createProduct();
    await record({ [productId]: 1 }, {}, author.token);
    await post(`/employees/${author.id}/disable`, superAdmin).expect(200);
    const { body } = await history(productId).expect(200);
    expect(body.movements[0].author).toEqual({ id: author.id, name: 'Taras' });
  });

  it('still shows the history of an Archived Product', async () => {
    const productId = await createProduct();
    const delivery = await record({ [productId]: 1 });
    const sale = await record(
      { [productId]: 1 },
      { type: 'ISSUE', reason: 'SALE' },
    );
    await post(`/products/${productId}/archive`, manager.token).expect(200);
    const { body } = await history(productId).expect(200);
    expect(idsOf(body)).toEqual([sale.id, delivery.id]);
  });

  it('filters by type and by Reason, alone and together', async () => {
    const productId = await createProduct();
    const lines = { [productId]: 1 };
    const comment = 'Stock count';
    const ids: Record<string, string> = {};
    for (const [name, type, reason] of [
      ['delivery', 'RECEIPT', 'DELIVERY'],
      ['found', 'RECEIPT', 'CORRECTION'],
      ['sale', 'ISSUE', 'SALE'],
      ['lost', 'ISSUE', 'CORRECTION'],
    ]) {
      ids[name] = (await record(lines, { type, reason, comment })).id;
    }
    for (const [query, expected] of [
      [{ type: 'RECEIPT' }, [ids.found, ids.delivery]],
      [{ reason: 'CORRECTION' }, [ids.lost, ids.found]],
      [{ type: 'ISSUE', reason: 'CORRECTION' }, [ids.lost]],
      [{ type: 'RECEIPT', reason: 'SALE' }, []],
    ] as const) {
      const { body } = await history(productId, query).expect(200);
      expect(idsOf(body), JSON.stringify(query)).toEqual(expected);
    }
  });

  it('refuses an unknown filter value', async () => {
    const productId = await createProduct();
    for (const query of [
      { type: 'TRANSFER' },
      { type: 'receipt' },
      { type: '' },
      { type: ['RECEIPT', 'ISSUE'] },
      { reason: 'GIFT' },
      { type: 'RECEIPT', reason: 'GIFT' },
    ]) {
      const { status } = await history(productId, query);
      expect(status, JSON.stringify(query)).toBe(400);
    }
  });

  it('gives pages of 50 records, also when a Movement is recorded in between', async () => {
    const productId = await createProduct();
    const ids: string[] = [];
    // One after another, so that the order is known.
    for (let count = 0; count < 100; count++) {
      ids.unshift((await record({ [productId]: 1 })).id);
    }
    const first = await history(productId).expect(200);
    expect(idsOf(first.body)).toEqual(ids.slice(0, 50));
    await record({ [productId]: 1 });
    const cursor = first.body.nextCursor;
    const second = await history(productId, { cursor }).expect(200);
    expect(idsOf(second.body)).toEqual(ids.slice(50));
    // The last page is full, but there is nothing after it.
    expect(second.body.nextCursor).toBeNull();
  });

  it('applies the filters to every page and keeps a stable order for equal times', async () => {
    const productId = await createProduct();
    const lines = { [productId]: 1 };
    const deliveries: string[] = [];
    for (let count = 0; count < 60; count++) {
      deliveries.push((await record(lines)).id);
      if (count % 6 === 0) await record(lines, { reason: 'RETURN' });
    }
    // The server sets the time, so only the database can make the times equal.
    await app.get(PrismaService).movement.updateMany({
      where: { lines: { some: { productId } } },
      data: { createdAt: new Date() },
    });

    const query = { type: 'RECEIPT', reason: 'DELIVERY' };
    const first = await history(productId, query).expect(200);
    const again = await history(productId, query).expect(200);
    expect(again.body).toEqual(first.body);
    const cursor = first.body.nextCursor;
    const second = await history(productId, { ...query, cursor }).expect(200);
    expect(second.body.nextCursor).toBeNull();
    const firstIds = idsOf(first.body);
    expect(firstIds).toHaveLength(50);
    expect([...firstIds, ...idsOf(second.body)].toSorted()).toEqual(
      deliveries.toSorted(),
    );
  });

  it('refuses an invalid cursor', async () => {
    const productId = await createProduct();
    await record({ [productId]: 1 });
    const other = await record({ [await createProduct()]: 1 });
    for (const cursor of ['', '1', unknownId, other.id]) {
      const { status } = await history(productId, { cursor });
      expect(status, cursor).toBe(400);
    }
  });
});
