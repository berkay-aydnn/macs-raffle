import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 2 ** 16, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };
const parameters = `scrypt:${options.N}:${options.r}:${options.p}`;

async function key(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${parameters}:${salt.toString('hex')}:${(await key(password, salt)).toString('hex')}`;
}

export async function verifyPassword(password: string, hash?: string): Promise<boolean> {
  const match = /^(scrypt:\d+:\d+:\d+):([a-f0-9]{32}):([a-f0-9]{64})$/.exec(hash ?? '');
  const valid = match?.[1] === parameters;
  const salt = valid ? Buffer.from(match[2]!, 'hex') : Buffer.alloc(16);
  const expected = valid ? Buffer.from(match[3]!, 'hex') : Buffer.alloc(32);
  return timingSafeEqual(await key(password, salt), expected) && valid;
}
