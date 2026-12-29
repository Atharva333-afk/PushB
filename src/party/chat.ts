import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { why } from '../git/repo.js';
import { onNextLine } from '../UI/box.js';
import { createMessenger } from './messenger.js';
import * as store from './store.js';

export const CHAT_HELP = [
  '  /@name your message   send a message',
  '  /chat name            read a conversation',
  '  /inbox                see who sent you something new',
  '  /search word          look through every conversation',
  '  /trust name           use a new key after comparing safety codes',
  '  /delete name          delete a conversation from this Mac',
  '  /export               save all your messages to a file',
].join('\n');

function show(messages: store.Message[]) {
  for (const { time, sender, recipient, text, status } of messages) {
    const when = new Date(time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    console.log(`  ${when}  ${sender} → ${recipient}: ${text}  [${status}]`);
  }
}

function showChat(name: string) {
  const messages = store.chatWith(name);
  if (messages.length === 0) return console.log(`No messages with ${name} yet.`);

  console.log(`Conversation with ${name}:`);
  show(messages);
}

function showInbox() {
  const waiting = store.unread();
  if (waiting.length === 0) return console.log('No unread messages.');

  for (const { sender, count } of waiting) {
    console.log(`  ${sender}: ${count} unread. Type /chat ${sender} to read.`);
  }
}

function showSearch(word: string) {
  const found = store.search(word);
  if (found.length === 0) return console.log(`Nothing found for ${word}.`);
  show(found);
}

function trust(name: string) {
  const key = store.keysOf(name)?.offered;
  if (!key) return console.log(`${name} has no new key to trust.`);

  console.log(`Safety code: ${store.codeWith(name)}`);
  console.log(`Type yes if ${name} sees the same one.`);
  onNextLine((line) => {
    if (line.toLowerCase() !== 'yes') console.log('Not trusted. Messages keep waiting.');
    else if (store.trustOffered(name, key)) console.log(`You trust the new key of ${name}. Waiting messages go out now.`);
    else console.log(`The key of ${name} changed again. Type /trust ${name} to see the new code.`);
  });
}

function deleteChat(name: string) {
  console.log(`Delete every message with ${name} from this Mac? This cannot be undone. Type yes to delete.`);
  onNextLine((line) => {
    if (line.toLowerCase() !== 'yes') return console.log('Nothing deleted.');
    console.log(`Deleted. Messages removed: ${store.forget(name)}`);
  });
}

function exportAll() {
  const file = `${homedir()}/Downloads/pushb-messages.json`;
  try {
    writeFileSync(file, JSON.stringify(store.everything(), null, 2), { mode: 0o600 });
    console.log(`Saved every message to ${file}`);
  } catch (err) {
    console.log(`Could not save your messages: ${why(err)}`);
  }
}

export async function startChat(host: string, code: string, user: string) {
  const send = await createMessenger(host, code, user);

  function message(name: string, text: string) {
    if (!name || !text) return console.log('Type /@name and then your message.');
    if (name === user.toLowerCase()) return console.log('That is you. Nothing sent.');
    if (text.length > 2000) return console.log('That is over 2000 characters. Nothing sent.');

    const others = store.people();
    if (others.includes(name)) return send(name, text);
    if (others.length === 0) return console.log('Nobody else is in the party yet. Nothing sent.');

    console.log(`Nobody here is called ${name}. Who is it for?`);
    others.forEach((other, i) => console.log(`  ${i + 1}) ${other}`));
    console.log('Type a number to send, or anything else to cancel.');
    onNextLine((line) => {
      const picked = others[Number(line) - 1];
      if (picked) send(picked, text);
      else console.log('Nothing sent.');
    });
  }

  function onLine(line: string) {
    const [command = ''] = line.split(/\s+/);
    const rest = line.slice(command.length).trim();
    const name = rest.toLowerCase();

    if (command.startsWith('/@')) message(command.slice(2).toLowerCase(), rest);
    else if (command === '/chat' && name) showChat(name);
    else if (command === '/inbox') showInbox();
    else if (command === '/search' && rest) showSearch(rest);
    else if (command === '/trust' && name) trust(name);
    else if (command === '/delete' && name) deleteChat(name);
    else if (command === '/export') exportAll();
    else return false;
    return true;
  }

  return { onLine };
}