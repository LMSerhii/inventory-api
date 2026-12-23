import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const HASH_BYTES = 32;
// 16 MB of memory per hash; one of the settings OWASP recommends for scrypt.
const COST = { N: 2 ** 14, r: 8, p: 5 };
const TEMPORARY_PASSWORD_TTL_MS = 72 * 60 * 60 * 1000;

const scryptAsync = promisify<string, string, number, object, Buffer>(scrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, HASH_BYTES, COST);
  return `${salt}:${hash.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  const [salt, hash] = passwordHash.split(':');
  return timingSafeEqual(
    await scryptAsync(password, salt, HASH_BYTES, COST),
    Buffer.from(hash, 'hex'),
  );
}

/** Returns the password to show once and the Employee fields to store. */
export async function createTemporaryPassword() {
  const password = randomBytes(10).toString('hex');
  return {
    password,
    stored: {
      passwordHash: await hashPassword(password),
      temporaryPasswordExpiresAt: new Date(
        Date.now() + TEMPORARY_PASSWORD_TTL_MS,
      ),
    },
  };
}
