import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// a special tag for this push, or nothing for the usual one
export async function diffTag(repo: string, before: string, after: string) {
  try {
    const url = `repos/${repo}/compare/${before}...${after}`;
    const { stdout } = await run('gh', ['api', url, '--jq', '[.files[] | {status, additions, deletions}]'], {
      timeout: 5000,
    });

    let added = 0;
    let removed = 0;
    for (const file of JSON.parse(stdout)) {
      // renamed and moved files say "renamed", so they don't count
      if (file.status === 'removed') return 'tags/deletefile.mp3';
      added += file.additions;
      removed += file.deletions;
    }
    if (removed > added) return 'tags/diff-.mp3';
  } catch (err) {
    // a brand new branch has nothing to compare with
    console.error('Could not count lines:', (err as Error).message);
  }
}