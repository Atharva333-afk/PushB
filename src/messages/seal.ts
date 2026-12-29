import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  diffieHellman,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

type Envelope = { id: string; sender: string; recipient: string };
type Person = { name: string; key: string };

export function publicHalf(key: KeyObject) {
  return createPublicKey(key).export({ format: 'jwk' }).x!;
}

function derive(mine: KeyObject, theirs: string, salt: Buffer, from: string, to: string) {
  const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: theirs }, format: 'jwk' });
  const secret = diffieHellman({ privateKey: mine, publicKey });
  const bytes = Buffer.from(hkdfSync('sha256', secret, salt, `PushB message v1 ${from} ${to}`, 44));
  return { key: bytes.subarray(0, 32), nonce: bytes.subarray(32) };
}

function label({ id, sender, recipient }: Envelope) {
  return Buffer.from(JSON.stringify([sender, recipient, id]));
}

export function seal(text: string, envelope: Envelope, mine: KeyObject, theirs: string) {
  const salt = randomBytes(32);
  const { key, nonce } = derive(mine, theirs, salt, publicHalf(mine), theirs);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(label(envelope));

  const locked = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([salt, locked, cipher.getAuthTag()]).toString('base64');
}

export function open(sealed: string, envelope: Envelope, mine: KeyObject, theirs: string) {
  try {
    const bytes = Buffer.from(sealed, 'base64');
    if (bytes.toString('base64') !== sealed) return undefined;

    const salt = bytes.subarray(0, 32);
    const locked = bytes.subarray(32, -16);
    const tag = bytes.subarray(-16);

    const { key, nonce } = derive(mine, theirs, salt, theirs, publicHalf(mine));
    const decipher = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    decipher.setAAD(label(envelope));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(locked), decipher.final()]).toString();
  } catch {
    return undefined;
  }
}

function digits({ name, key }: Person) {
  const hash = createHash('sha256')
    .update(JSON.stringify(['PushB safety code v1', name, key]))
    .digest('hex');
  return String(BigInt(`0x${hash}`) % 10n ** 16n).padStart(16, '0');
}

export function safetyCode(me: Person, other: Person) {
  const both = [digits(me), digits(other)].sort().join('');
  return both.match(/.{4}/g)!.join(' ');
}