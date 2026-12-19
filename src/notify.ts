import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// reading the text from argv means a weird commit message can't run as AppleScript
const script = `on run argv
  display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv)
end run`;

export async function notify(title: string, subtitle: string, message: string) {
  await run('osascript', ['-e', script, title, subtitle, message]);
}