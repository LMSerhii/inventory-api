import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';

describe('Database', () => {
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
  });

  afterAll(async () => {
    await module?.close();
  });

  it('runs a query against the test database', async () => {
    const rows = await module.get(PrismaService)
      .$queryRaw`SELECT current_database() AS name`;
    expect(rows).toEqual([{ name: 'inventory_test' }]);
  });
});
