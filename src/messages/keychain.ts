import { execFile } from 'node:child_process';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { promisify } from 'node:util';

const run = promisify(execFile);

async function read(service: string, user: string) {
  const { stdout } = await run('security', ['find-generic-password', '-s', service, '-a', user, '-w']);
  return stdout.trim();
}

function add(service: string, user: string, secret: string, options: string[]) {
  if (!/^[A-Za-z0-9-]+$/.test(user)) throw new Error('that name cannot go in the keychain');
  if (!/^[0-9a-f]+$/.test(secret)) throw new Error('that secret cannot go in the keychain');

  const command = ['add-generic-password', ...options, '-s', service, '-a', user, '-w', secret];
  return new Promise<void>((resolve, reject) => {
    const security = execFile('security', ['-i'], (err) => (err ? reject(err) : resolve()));
    security.stdin!.end(`${command.join(' ')}\n`);
  });
}

export function readToken(user: string) {
  return read('pushb', user).catch(() => '');
}

export async function saveToken(user: string, token: string) {
  await add('pushb', user, token, ['-U']);
}

async function readKey(user: string) {
  try {
    return await read('pushb-key', user);
  } catch (err) {
    if ((err as { code?: number }).code === 44) return '';
    throw new Error('the keychain did not give out your message key', { cause: err });
  }
}

async function saveKey(user: string, key: string) {
  await add('pushb-key', user, key, []);
  if ((await readKey(user)) !== key) throw new Error('the keychain did not keep your message key');
}

export async function myKey(user: string) {
  const saved = await readKey(user);
  if (saved) return createPrivateKey({ key: Buffer.from(saved, 'hex'), format: 'der', type: 'pkcs8' });

  const { privateKey } = generateKeyPairSync('x25519');
  await saveKey(user, privateKey.export({ format: 'der', type: 'pkcs8' }).toString('hex'));
  return privateKey;
}