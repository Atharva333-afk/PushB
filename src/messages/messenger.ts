import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { clean } from '../commands/push.js';
import { why } from '../git/repo.js';
import { isKey } from '../party/party.js';
import { notify } from '../sound/notify.js';
import { myKey, readToken, saveToken } from './keychain.js';
import { open, publicHalf, seal } from './seal.js';
import * as store from './store.js';

type Letter = { id: string; sender: string; time: number; sealed: string };
type Mail = { inbox: Letter[]; delivered: string[]; refused: string[]; keys: [string, string][] };

function keyChanged(name: string) {
  return Boolean(store.keysOf(name)?.offered);
}

export async function createMessenger(host: string, code: string, user: string) {
  const me = user.toLowerCase();
  const myPrivateKey = await myKey(me);
  let token = await readToken(me);

  let names: string[] = [];
  let opened: string[] = [];
  let refused: string[] = [];
  const warned = new Map<string, string>();
  let online = true;
  let wake = new AbortController();

  async function call(method: string, path: string, body?: unknown) {
    const res = await fetch(host + path, {
      method,
      headers: { 'x-party-code': code, 'x-user-token': token },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
    if (res.status >= 500) throw new Error(`party said ${res.status}`);

    const data = JSON.parse(await res.text(), (_, value) => (typeof value === 'string' ? clean(value) : value));
    return { status: res.status, data };
  }

  async function register() {
    const { status, data } = await call('POST', `/party/register?user=${encodeURIComponent(me)}`, {
      key: publicHalf(myPrivateKey),
    });
    if (status !== 200) throw new Error(data.error);

    if (data.token !== token) await saveToken(me, data.token);
    token = data.token;
    store.setMyself(me, publicHalf(myPrivateKey));
  }

  function learnKeys(keys: [string, string][]) {
    const others = keys.filter(([name, key]) => /^[a-z0-9-]+$/.test(name) && name !== me && isKey(key));
    names = others.map(([name]) => name);
    store.setPeople(names);

    for (const [name, key] of others) {
      store.offerKey(name, key);
      if (!keyChanged(name) || warned.get(name) === key) continue;

      warned.set(name, key);
      console.log(`The key of ${name} changed. It can be a new Mac, or the host pretending to be ${name}.`);
      console.log(`  Messages with ${name} wait. Compare safety codes, then type /trust ${name}.`);
    }
  }

  function receive({ id, sender, time, sealed }: Letter) {
    // a letter nobody here can open is refused, or it waits at the front of the inbox forever
    if (!names.includes(sender)) {
      refused.push(id);
      return;
    }
    if (keyChanged(sender)) return;

    const text = open(sealed, { id, sender, recipient: me }, myPrivateKey, store.keysOf(sender)!.trusted);
    if (text === undefined) {
      refused.push(id);
      console.log(`A message from ${sender} would not open, so it is not shown.`);
      return;
    }

    const message = { id, sender, recipient: me, time, text: clean(text), status: 'received' };
    const isNew = store.save(message, true);
    // confirmed only once saved, so a save that fails is tried again on the next sync
    opened.push(id);
    if (!isNew) return;
    notify(`Message from ${sender}`, `Reply with /@${sender}`, message.text).catch((err) => console.error(why(err)));
  }

  function showResults({ delivered, refused }: Mail) {
    for (const id of delivered) {
      if (!store.setStatus(id, 'sent', 'delivered')) continue;
      const { recipient, text } = store.find(id)!;
      console.log(`  Delivered to ${recipient}: ${text}`);
    }

    for (const id of refused) {
      if (!store.setStatus(id, 'sent', 'failed')) continue;
      const { recipient, text } = store.find(id)!;
      console.log(`  FAILED, it would not open for ${recipient}. Send it again: ${text}`);
    }
  }

  async function deliver({ id, recipient, text }: store.Message) {
    if (!names.includes(recipient) || keyChanged(recipient)) return;

    let sealed: string;
    try {
      sealed = seal(text, { id, sender: me, recipient }, myPrivateKey, store.keysOf(recipient)!.trusted);
    } catch {
      store.setStatus(id, 'queued', 'failed');
      console.log(`  FAILED, the message key of ${recipient} does not work. Not sent: ${text}`);
      return;
    }
    const { status, data } = await call('POST', '/party/mail', { id, to: recipient, sealed });
    if (status === 200) {
      store.setStatus(id, 'queued', 'sent');
    } else if ([400, 404, 413].includes(status)) {
      store.setStatus(id, 'queued', 'failed');
      console.log(`  FAILED, ${data.error}. Not sent: ${text}`);
    } else {
      throw new Error(data.error);
    }
  }

  async function sync() {
    const query = new URLSearchParams({
      got: opened.join(),
      refused: refused.join(),
      hold: names.filter(keyChanged).join(),
    });
    const { status, data } = await call('GET', `/party/mail?${query}`);
    if (status !== 200) throw new Error(data.error);

    opened = [];
    refused = [];
    learnKeys(data.keys);
    data.inbox.forEach(receive);
    showResults(data);
    for (const message of store.queued()) await deliver(message);
  }

  async function run() {
    store.sendAgain();
    while (true) {
      try {
        await sync();
        if (!online) console.log('Connected to the party again.');
        online = true;
      } catch (err) {
        if (online) console.log(`No connection to the party (${why(err)}). Messages wait until it is back.`);
        online = false;
      }
      await sleep(2000, undefined, { signal: wake.signal }).catch(() => {});
      wake = new AbortController();
    }
  }

  function send(to: string, text: string) {
    const name = to.toLowerCase();
    store.save({ id: randomUUID(), sender: me, recipient: name, time: Date.now(), text, status: 'queued' }, false);
    console.log(`  To ${name}: ${text}`);
    if (!online) console.log('  It will send when the party is back.');
    else if (keyChanged(name)) console.log(`  It waits until you type /trust ${name}.`);
    wake.abort();
  }

  await register();
  void run();
  return send;
}