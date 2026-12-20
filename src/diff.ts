import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function removedMore(repo: string, before: string, after: string) {
  try {
    const url = `repos/${repo}/compare/${before}...${after}`;
    const { stdout } = await run('gh', ['api', url, '--jq', '[.files[] | {additions, deletions}]'], {
      timeout: 5000,
    });

    let added = 0;
    let removed = 0;
    for (const file of JSON.parse(stdout)) {
      added += file.additions;
      removed += file.deletions;
    }
    return removed > added;
  } catch (err) {
    // a brand new branch has nothing to compare with
    console.error('Could not count lines:', (err as Error).message);
    return false;
  }
}