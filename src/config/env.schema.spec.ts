import { envSchema } from './env.schema.js';

const DATABASE_URL = 'postgresql://localhost/inventory';

describe('envSchema', () => {
  it('reads the variables', () => {
    expect(envSchema.parse({ DATABASE_URL, PORT: '4000' })).toEqual({
      DATABASE_URL,
      PORT: 4000,
    });
  });

  it.each([undefined, ''])('uses port 3000 for PORT %j', (PORT) => {
    expect(envSchema.parse({ DATABASE_URL, PORT }).PORT).toBe(3000);
  });

  it.each([undefined, ''])('rejects DATABASE_URL %j', (value) => {
    expect(() => envSchema.parse({ DATABASE_URL: value })).toThrow(
      'DATABASE_URL',
    );
  });

  it.each(['abc', '0', '70000'])('rejects PORT %j', (PORT) => {
    expect(() => envSchema.parse({ DATABASE_URL, PORT })).toThrow('PORT');
  });
});
