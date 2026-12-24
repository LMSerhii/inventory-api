import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  addProduct,
  createTestApp,
  hireEmployee,
  hireTeam,
  raceOnRow,
  type Person,
  type TestApp,
  unknownId,
} from './test-app.js';

interface Line {
  productId: string;
  quantity: unknown;
}

// The tests share the Employees and create their own Products.
describe('Movements', () => {
  let app: TestApp;
  let superAdmin: string;
  let manager: Person;
  let staff: Person;

  const post = (path: string, token: string, body?: object) =>
    request(app.getHttpServer())
      .post(path)
      .auth(token, { type: 'bearer' })
      .send(body);
  const get = (path: string, token = staff.token) =>
    request(app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
  const record = (body?: object, token = staff.token) =>
    post('/movements', token, body);

  /** A Receipt of a Delivery, unless `fields` say otherwise. */
  const receipt = (lines: Line[], fields: object = {}) => ({
    type: 'RECEIPT',
    reason: 'DELIVERY',
    lines,
    ...fields,
  });
  /** An Issue of a Sale, unless `fields` say otherwise. */
  const issue = (lines: Line[], fields: object = {}) => ({
    type: 'ISSUE',
    reason: 'SALE',
    lines,
    ...fields,
  });

  /** Creates a Product, with an opening Balance if there is one, and returns its id. */
  const createProduct = async (balance = 0, unit = 'KILOGRAM') => {
    const { id } = await addProduct(app, manager.token, { unit });
    if (balance) {
      await record(receipt([{ productId: id, quantity: balance }])).expect(201);
    }
    return id;
  };
  const balances = async (...ids: string[]) => {
    const { body } = await get('/products').expect(200);
    return ids.map(
      (id) => body.find((product: { id: string }) => product.id === id).balance,
    );
  };

  beforeAll(async () => {
    app = await createTestApp();
    ({ superAdmin, manager, staff } = await hireTeam(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('records a Movement, changes the Balances and shows it to every Role', async () => {
    const coffee = await createProduct();
    const tea = await createProduct(5);
    const before = Date.now();
    const { body } = await record(
      receipt(
        [
          { productId: tea, quantity: 0.125 },
          { productId: coffee, quantity: 2.5 },
        ],
        {
          comment: ' Two boxes ',
          author: { id: manager.id },
          authorId: manager.id,
          createdAt: '2020-01-01T00:00:00.000Z',
        },
      ),
    ).expect(201);
    expect(body).toEqual({
      id: expect.any(String),
      type: 'RECEIPT',
      reason: 'DELIVERY',
      comment: 'Two boxes',
      createdAt: expect.any(String),
      author: { id: staff.id, name: 'STAFF' },
      // Ordered by the Product's name.
      lines: [
        {
          product: {
            id: coffee,
            name: expect.any(String),
            sku: expect.any(String),
            unit: 'KILOGRAM',
          },
          quantity: 2.5,
        },
        {
          product: {
            id: tea,
            name: expect.any(String),
            sku: expect.any(String),
            unit: 'KILOGRAM',
          },
          quantity: 0.125,
        },
      ],
    });
    const recordedAt = Date.parse(body.createdAt);
    expect(recordedAt).toBeGreaterThan(before - 5000);
    expect(recordedAt).toBeLessThan(Date.now() + 5000);
    expect(await balances(coffee, tea)).toEqual([2.5, 5.125]);

    const admin = await hireEmployee(app, superAdmin, 'ADMIN');
    for (const token of [superAdmin, admin.token, manager.token, staff.token]) {
      await get(`/movements/${body.id}`, token).expect(200, body);
    }
  });

  it('returns 404 for an unknown Movement and 400 for an id that is not a UUID', async () => {
    await get(`/movements/${unknownId}`).expect(404);
    await get('/movements/1').expect(400);
  });

  it('requires a valid token on both endpoints', async () => {
    await record(undefined, 'unknown').expect(401);
    await get(`/movements/${unknownId}`, 'unknown').expect(401);
    await request(app.getHttpServer()).post('/movements').expect(401);
    await request(app.getHttpServer())
      .get(`/movements/${unknownId}`)
      .expect(401);
  });

  it.each([
    ['RECEIPT', 'DELIVERY', 201],
    ['RECEIPT', 'RETURN', 201],
    ['RECEIPT', 'CORRECTION', 201],
    ['RECEIPT', 'SALE', 400],
    ['RECEIPT', 'WRITE_OFF', 400],
    ['ISSUE', 'SALE', 201],
    ['ISSUE', 'WRITE_OFF', 201],
    ['ISSUE', 'CORRECTION', 201],
    ['ISSUE', 'DELIVERY', 400],
    ['ISSUE', 'RETURN', 400],
  ])('answers %s with the Reason %s with %i', async (type, reason, status) => {
    const productId = await createProduct(5);
    const lines = [{ productId, quantity: 1 }];
    const comment = 'Stock count';
    await record({ type, reason, comment, lines }, manager.token).expect(
      status,
    );
    const change = type === 'RECEIPT' ? 1 : -1;
    expect(await balances(productId)).toEqual([
      status === 201 ? 5 + change : 5,
    ]);
  });

  it('lets the Super Admin and an Admin record Movements, also Corrections', async () => {
    const productId = await createProduct();
    const lines = [{ productId, quantity: 1 }];
    const admin = await hireEmployee(app, superAdmin, 'ADMIN', 'Iryna');
    for (const token of [superAdmin, admin.token]) {
      await record(receipt(lines), token).expect(201);
      await record(
        receipt(lines, { reason: 'CORRECTION', comment: 'Stock count' }),
        token,
      ).expect(201);
    }
    expect(await balances(productId)).toEqual([4]);
  });

  it('refuses a Correction by Staff', async () => {
    const productId = await createProduct(5);
    const lines = [{ productId, quantity: 1 }];
    const fields = { reason: 'CORRECTION', comment: 'Stock count' };
    await record(receipt(lines, fields)).expect(403);
    await record(issue(lines, fields)).expect(403);
    expect(await balances(productId)).toEqual([5]);
  });

  it('requires a comment only for a Correction', async () => {
    const lines = [{ productId: await createProduct(), quantity: 1 }];
    for (const comment of [undefined, null, '', ' ']) {
      await record(
        receipt(lines, { reason: 'CORRECTION', comment }),
        manager.token,
      ).expect(400);
      const { body } = await record(receipt(lines, { comment })).expect(201);
      expect(body.comment).toBeNull();
    }
  });

  it('accepts values up to the limits', async () => {
    const [first, ...others] = await Promise.all(
      Array.from({ length: 100 }, () => createProduct()),
    );
    const { body } = await record(
      receipt(
        [
          { productId: first, quantity: 1_000_000 },
          ...others.map((productId) => ({ productId, quantity: 0.001 })),
        ],
        { comment: 'a'.repeat(500) },
      ),
    ).expect(201);
    expect(body.lines).toHaveLength(100);
    expect(await balances(first, others[98])).toEqual([1_000_000, 0.001]);
  });

  it('refuses invalid input', async () => {
    const productId = await createProduct();
    const line = { productId, quantity: 1 };
    const inputs: [string, object | undefined][] = [
      ['no body', undefined],
      ['no type', receipt([line], { type: undefined })],
      ['an unknown type', receipt([line], { type: 'TRANSFER' })],
      ['no Reason', receipt([line], { reason: undefined })],
      ['an unknown Reason', receipt([line], { reason: 'GIFT' })],
      ['a long comment', receipt([line], { comment: 'a'.repeat(501) })],
      ['a NUL character', receipt([line], { comment: 'a\0b' })],
      ['no lines', receipt([])],
      ['missing lines', { type: 'RECEIPT', reason: 'DELIVERY' }],
      [
        '101 lines',
        receipt(
          Array.from({ length: 101 }, (_, index) => ({
            productId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
            quantity: 1,
          })),
        ),
      ],
      ['a repeated Product', receipt([line, { productId, quantity: 2 }])],
      [
        'a repeated Product in another letter case',
        receipt([line, { productId: productId.toUpperCase(), quantity: 2 }]),
      ],
      ['a bad Product id', receipt([{ productId: '1', quantity: 1 }])],
      ...[undefined, null, '1', 0, -1, 0.0001, 1.0005, 1_000_000.001].map(
        (quantity): [string, object] => [
          `the quantity ${JSON.stringify(quantity)}`,
          receipt([{ productId, quantity }]),
        ],
      ),
    ];
    for (const [name, body] of inputs) {
      const { status } = await record(body);
      expect(status, name).toBe(400);
    }
    expect(await balances(productId)).toEqual([0]);
  });

  it('refuses an unknown Product and records nothing', async () => {
    const productId = await createProduct();
    await record(
      receipt([
        { productId, quantity: 1 },
        { productId: unknownId, quantity: 1 },
      ]),
    ).expect(404);
    expect(await balances(productId)).toEqual([0]);
  });

  it('refuses a fraction of a piece, but accepts whole pieces', async () => {
    const pieces = await createProduct(0, 'PIECE');
    const metres = await createProduct(0, 'METRE');
    const linesOf = (quantity: number) => [
      { productId: metres, quantity: 0.5 },
      { productId: pieces, quantity },
    ];
    await record(receipt(linesOf(1.5))).expect(400);
    expect(await balances(pieces, metres)).toEqual([0, 0]);
    await record(receipt(linesOf(2))).expect(201);
    expect(await balances(pieces, metres)).toEqual([2, 0.5]);
  });

  it('adds and subtracts fractions exactly', async () => {
    const productId = await createProduct(0.1);
    await record(receipt([{ productId, quantity: 0.2 }])).expect(201);
    expect(await balances(productId)).toEqual([0.3]);
    // With floating-point numbers, 0.3 - 0.1 would be less than 0.2.
    await record(issue([{ productId, quantity: 0.1 }])).expect(201);
    await record(issue([{ productId, quantity: 0.2 }])).expect(201);
    await record(receipt([{ productId, quantity: 1.005 }])).expect(201);
    expect(await balances(productId)).toEqual([1.005]);
  });

  it('refuses the whole Issue and names every Product that is short', async () => {
    const enough = await createProduct(5);
    const short = await createProduct(1);
    const empty = await createProduct();
    const { body } = await record(
      issue([
        { productId: empty, quantity: 0.001 },
        { productId: enough, quantity: 5 },
        { productId: short, quantity: 1.001 },
      ]),
    ).expect(409);
    expect(body).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: expect.any(String),
      productIds: [empty, short],
    });
    expect(await balances(enough, short, empty)).toEqual([5, 1, 0]);
    // The history has only the opening Receipts.
    for (const [productId, quantities] of [
      [enough, [5]],
      [short, [1]],
      [empty, []],
    ] as const) {
      const history = await get(`/products/${productId}/movements`).expect(200);
      expect(
        history.body.movements.map(
          ({ quantity }: { quantity: number }) => quantity,
        ),
      ).toEqual(quantities);
    }
  });

  it('has a database that itself refuses a negative Balance', async () => {
    const productId = await createProduct(1);
    // The API refuses it earlier, so only the database can show that it does too.
    await expect(
      app.get(PrismaService).product.update({
        where: { id: productId },
        data: { balance: { decrement: 1.001 } },
      }),
    ).rejects.toThrow('Product_balance_check');
    expect(await balances(productId)).toEqual([1]);
  });

  it('issues the last stock only once in parallel', async () => {
    const productId = await createProduct(3);
    const body = issue([{ productId, quantity: 3 }]);
    const [first, second] = await raceOnRow(
      app,
      'Product',
      productId,
      record(body),
      record(body),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.productIds).toEqual([productId]);
    expect(await balances(productId)).toEqual([0]);
  });

  it('records parallel Movements with the same Products in a different order', async () => {
    const ids = await Promise.all(
      Array.from({ length: 5 }, () => createProduct(10)),
    );
    const lines = ids.map((productId) => ({ productId, quantity: 1 }));
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        record(issue(index % 2 ? lines : lines.toReversed())),
      ),
    );
    expect(responses.map(({ status }) => status)).toEqual(
      Array.from({ length: 8 }, () => 201),
    );
    expect(await balances(...ids)).toEqual([2, 2, 2, 2, 2]);
  });

  it('keeps the author after they become a Disabled Employee', async () => {
    const author = await hireEmployee(app, superAdmin, 'STAFF', 'Taras');
    const productId = await createProduct();
    const { body } = await record(
      receipt([{ productId, quantity: 1 }]),
      author.token,
    ).expect(201);
    await post(`/employees/${author.id}/disable`, superAdmin).expect(200);
    const movement = await get(`/movements/${body.id}`).expect(200);
    expect(movement.body.author).toEqual({ id: author.id, name: 'Taras' });
  });

  it('has no endpoint that changes or deletes a Movement, and keeps what it refers to', async () => {
    const productId = await createProduct();
    const { body } = await record(receipt([{ productId, quantity: 1 }])).expect(
      201,
    );
    const path = `/movements/${body.id}`;
    for (const method of ['put', 'patch', 'delete'] as const) {
      await request(app.getHttpServer())
        [method](path)
        .auth(superAdmin, { type: 'bearer' })
        .expect(404);
    }
    // No endpoint deletes these, so only the database can show that it refuses.
    const prisma = app.get(PrismaService);
    await expect(
      prisma.product.delete({ where: { id: productId } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.employee.delete({ where: { id: staff.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await get(path).expect(200, body);
  });
});
