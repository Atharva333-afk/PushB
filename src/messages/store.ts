import { chmodSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { safetyCode } from './seal.js';

export type Message = {
  id: string;
  sender: string;
  recipient: string;
  time: number;
  text: string;
  status: string;
};

const folder = `${homedir()}/.pushb`;
mkdirSync(folder, { recursive: true, mode: 0o700 });
chmodSync(folder, 0o700);

const file = `${folder}/messages.db`;
const db = new DatabaseSync(file);
chmodSync(file, 0o600);
db.exec(`
  PRAGMA busy_timeout = 2000;
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender TEXT NOT NULL,
    recipient TEXT NOT NULL,
    time INTEGER NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL,
    unread INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS people (name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS me (row INTEGER PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS keys (name TEXT PRIMARY KEY, trusted TEXT NOT NULL, offered TEXT);
  CREATE TABLE IF NOT EXISTS deleted (id TEXT PRIMARY KEY);
`);

function messages(sql: string, ...values: string[]) {
  return db.prepare(`SELECT * FROM messages ${sql}`).all(...values) as unknown as Message[];
}

export function save(message: Message, isUnread: boolean) {
  const { id, sender, recipient, time, text, status } = message;
  const deleted = db.prepare('SELECT id FROM deleted WHERE id = ?').get(id);
  if (deleted) return false;

  const insert = db.prepare('INSERT OR IGNORE INTO messages VALUES (?, ?, ?, ?, ?, ?, ?)');
  return insert.run(id, sender, recipient, time, text, status, isUnread ? 1 : 0).changes === 1;
}

export function setStatus(id: string, from: string, to: string) {
  const update = db.prepare('UPDATE messages SET status = ? WHERE id = ? AND status = ?');
  return update.run(to, id, from).changes === 1;
}

export function sendAgain() {
  db.exec("UPDATE messages SET status = 'queued' WHERE status = 'sent'");
}

export function queued() {
  return messages("WHERE status = 'queued' ORDER BY time");
}

export function find(id: string) {
  return messages('WHERE id = ?', id)[0];
}

export function chatWith(name: string) {
  db.prepare('UPDATE messages SET unread = 0 WHERE sender = ?').run(name);
  return messages('WHERE ? IN (sender, recipient) ORDER BY time', name);
}

export function search(word: string) {
  return messages('WHERE instr(lower(text), lower(?)) > 0 ORDER BY time', word);
}

export function everything() {
  return messages('ORDER BY time');
}

export function unread() {
  const sql = 'SELECT sender, COUNT(*) AS count FROM messages WHERE unread = 1 GROUP BY sender';
  return db.prepare(sql).all() as { sender: string; count: number }[];
}

export function forget(name: string) {
  db.prepare('INSERT OR IGNORE INTO deleted SELECT id FROM messages WHERE ? IN (sender, recipient)').run(name);
  return db.prepare('DELETE FROM messages WHERE ? IN (sender, recipient)').run(name).changes;
}

export function setPeople(names: string[]) {
  const add = db.prepare('INSERT OR IGNORE INTO people VALUES (?)');
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM people');
    for (const name of names) add.run(name);
    db.exec('COMMIT');
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

export function people() {
  const rows = db.prepare('SELECT name FROM people ORDER BY name').all();
  return rows.map((row) => String(row.name));
}

export function setMyself(name: string, key: string) {
  db.prepare('INSERT OR REPLACE INTO me VALUES (1, ?, ?)').run(name, key);
}

function myself() {
  return db.prepare('SELECT name, key FROM me').get() as { name: string; key: string } | undefined;
}

export function offerKey(name: string, key: string) {
  db.prepare('INSERT OR IGNORE INTO keys (name, trusted) VALUES (?, ?)').run(name, key);
  db.prepare('UPDATE keys SET offered = NULLIF(?, trusted) WHERE name = ?').run(key, name);
}

export function keysOf(name: string) {
  const row = db.prepare('SELECT trusted, offered FROM keys WHERE name = ?').get(name);
  return row as { trusted: string; offered: string | null } | undefined;
}

export function trustOffered(name: string, key: string) {
  const update = db.prepare('UPDATE keys SET trusted = offered, offered = NULL WHERE name = ? AND offered = ?');
  return update.run(name, key).changes === 1;
}

export function codeWith(name: string) {
  const me = myself();
  const keys = keysOf(name);
  if (!me || !keys) return undefined;
  return safetyCode(me, { name, key: keys.offered ?? keys.trusted });
}