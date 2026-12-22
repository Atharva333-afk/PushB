import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);



// reading the text from argv means a weird commit message can't run as AppleScript
const script = `on run argv
  display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv)
export async function notify(title: string, subtitle: string, message: string) {
  // names and commit messages come from other people, so drop control characters
  const clean = (text: string) => text.replace(/\p{Cc}/gu, '');
  const time = new Date().toLocaleTimeString();
  console.log(`\n${time}  ${clean(title)}\n  ${subtitle}\n  ${clean(message)}`);

  await run('osascript', ['-e', script, title, subtitle, message]);
}

 string, message: string) {
  await run('osascript', ['-e', script, title, subtitle, message]);
}