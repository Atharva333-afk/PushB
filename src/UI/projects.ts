import { fit } from './panel.js';
import { clean } from '../commands/push.js';
import { gh, why } from '../git/repo.js';
import type { App, Key, Section } from './section.js';
import { ago, around, bold, dim, flip, short, wrap } from './text.js';

type Issue = { number: number; title: string; kind: string; people: string[]; time: number };
type List = { repo: string; isPublic: boolean; me: string; labels: string[]; issues: Issue[]; older: number };
type Question = { text: string; commands: string[][] };
type Node = {
  number: number;
  title: string;
  createdAt: string;
  assignees: { nodes: { login: string }[] };
  labels: { nodes: { name: string }[] };
};

const GROUPS = { goal: 'Goals', bug: 'Bugs', other: 'Other' };

const ACTIONS: Record<string, { does: string; command: string[] }> = {
  take: { does: 'puts you on', command: ['edit', '--add-assignee', '@me'] },
  drop: { does: 'takes you off', command: ['edit', '--remove-assignee', '@me'] },
  done: { does: 'closes', command: ['close'] },
};

const QUERY = `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    nameWithOwner visibility hasIssuesEnabled
    goal: label(name: "goal") { name }
    bug: label(name: "bug") { name }
    issues(states: OPEN, first: 100, orderBy: { field: CREATED_AT, direction: DESC }) {
      totalCount
      nodes { number title createdAt assignees(first: 10) { nodes { login } } labels(first: 20) { nodes { name } } }
    }
  }
}`;

function widest(texts: string[]) {
  return Math.max(0, ...texts.map((text) => [...text].length));
}

function reason(err: unknown) {
  return clean(why(err).replace(/\s+/g, ' '));
}

function problem(err: unknown, folder: string) {
  const { code } = err as { code?: string | number };
  const text = reason(err);
  if (code === 'ENOENT') return 'Projects needs the GitHub CLI. Get it from https://cli.github.com';
  if (code === 4 || text.includes('HTTP 401')) return 'Not signed in to GitHub. Type gh auth login in a terminal.';
  if (text.includes('not a git repository')) return `${folder} is not a git repo. Open one in Folders.`;
  if (text.includes('no git remotes')) return 'This repo is not connected to GitHub yet. Type /push to connect it.';
  if (text.includes('known GitHub host')) return 'This repo is not on GitHub, so it has no issues to show.';
  return `Could not load the issues. (${text})`;
}

function toIssue(node: Node): Issue {
  const labels = node.labels.nodes.map((label) => label.name.toLowerCase());
  return {
    number: node.number,
    title: clean(node.title),
    kind: ['goal', 'bug'].find((kind) => labels.includes(kind)) ?? 'other',
    people: node.assignees.nodes.map((person) => person.login),
    time: Date.parse(node.createdAt),
  };
}

async function readIssues(folder: string): Promise<List> {
  const answer = await gh(folder, 'api', 'graphql', '-F', 'owner={owner}', '-F', 'name={repo}', '-f', `query=${QUERY}`);
  const { viewer, repository } = JSON.parse(answer).data;
  if (!repository.hasIssuesEnabled) throw new Error(`Issues are turned off for ${repository.nameWithOwner}.`);

  const found: Issue[] = repository.issues.nodes.map(toIssue);
  return {
    repo: repository.nameWithOwner,
    isPublic: repository.visibility === 'PUBLIC',
    me: viewer.login,
    labels: ['goal', 'bug'].filter((kind) => repository[kind]),
    issues: Object.keys(GROUPS).flatMap((kind) => found.filter((issue) => issue.kind === kind)),
    older: repository.issues.totalCount - found.length,
  };
}

export function createProjects(app: App): Section {
  let folder = '';
  let list: List | undefined;
  let trouble = '';
  let note = '';
  let picked = 0;
  let loads = 0;
  let question: Question | undefined;

  function pick(index: number) {
    const last = (list?.issues.length ?? 0) - 1;
    picked = Math.max(Math.min(index, last), 0);
  }

  async function load() {
    const turn = ++loads;
    const from = app.folder();
    if (from !== folder) {
      folder = from;
      list = undefined;
      trouble = '';
    }

    try {
      const found = await readIssues(from);
      if (turn !== loads) return;
      list = found;
      trouble = '';
      pick(picked);
    } catch (err) {
      if (turn === loads) trouble = problem(err, from);
    }
  }

  function nameOf(person: string) {
    return person === list?.me ? 'you' : person;
  }

  function whoHas(issue: Issue) {
    return issue.people.map(nameOf).join(', ') || 'nobody';
  }

  function workingRows({ me, issues }: List, width: number, nameWidth: number) {
    const rows = [bold('Working on now')];
    const people = new Set([me, ...issues.flatMap((issue) => issue.people)]);
    for (const person of people) {
      let name = nameOf(person);
      for (const issue of issues.filter((one) => one.people.includes(person))) {
        const start = ` ${fit(short(name, nameWidth), nameWidth)}  #${issue.number} `;
        rows.push(start + short(issue.title, width - start.length));
        name = '';
      }
    }
    if (rows.length === 1) rows.push(dim(' nobody'));
    return rows;
  }

  function listRows(now: List, width: number) {
    const { issues, older } = now;
    const numberWidth = widest(issues.map((issue) => `#${issue.number}`));
    const nameWidth = Math.min(widest(issues.map(whoHas)), 16);
    const room = Math.max(width - numberWidth - nameWidth - 12, 1);
    const titleWidth = Math.min(widest(issues.map((issue) => issue.title)), room);

    const rows = workingRows(now, width, nameWidth);
    let at = 0;
    for (const [kind, heading] of Object.entries(GROUPS)) {
      const group = issues.filter((issue) => issue.kind === kind);
      if (kind === 'other' && group.length === 0) continue;

      rows.push('', bold(heading));
      if (group.length === 0) rows.push(dim(' none'));
      for (const issue of group) {
        const number = `#${issue.number}`.padEnd(numberWidth);
        const title = fit(short(issue.title, titleWidth), titleWidth);
        const who = fit(short(whoHas(issue), nameWidth), nameWidth);
        const row = ` ${number}  ${title}  ${who}  ${ago(issue.time).padStart(4)} `;
        const chosen = issue === issues[picked];
        if (chosen && picked > 0) at = rows.length;
        rows.push(chosen ? flip(row) : row);
      }
    }
    if (older > 0) rows.push('', dim(`and ${older} older on GitHub`));
    return { rows, at };
  }

  function draw(width: number, height: number) {
    const message = wrap(question?.text || note || trouble, width);
    if (!list) {
      const text = trouble ? message : [dim('Loading...')];
      return [bold('Projects'), '', ...text].slice(0, height);
    }

    const number = list.issues[picked]?.number;
    const examples = number ? ` take ${number}, drop ${number}, done ${number}.` : '';
    const help = wrap(`Type bug or goal and a title.${examples}`, width).map(dim);
    const foot = message[0] ? message : help;
    const { rows, at } = listRows(list, width);
    const shown = around(rows, at, Math.max(height - foot.length - 3, 0));
    return [`${bold('Projects')}   ${list.repo}`, '', ...shown, '', ...foot].slice(0, height);
  }

  function ask({ repo, isPublic }: List, what: string, commands: string[][]) {
    const where = isPublic ? `${repo}, a public repo anyone can see` : repo;
    question = {
      text: `This ${what} on ${where}. Type yes to do it, or anything else to cancel.`,
      commands: commands.map((command) => [...command, '--repo', repo]),
    };
  }

  function cancel() {
    question = undefined;
    app.hint('Cancelled. Nothing changed on GitHub.');
  }

  async function change(commands: string[][]) {
    note = 'Telling GitHub...';
    try {
      for (const command of commands) await gh(folder, ...command);
      note = '';
    } catch (err) {
      note = `GitHub did not confirm it. (${reason(err)})`;
    }
    await load();
    app.redraw();
  }

  function askAction(now: List, word: string, number: number) {
    const issue = now.issues.find((one) => one.number === number);
    if (!issue) return app.hint(`#${number} is not on this list.`);

    const { does, command } = ACTIONS[word]!;
    ask(now, `${does} #${number} "${issue.title}"`, [['issue', ...command, String(number)]]);
  }

  function askNew(now: List, kind: string, title: string) {
    const what = `opens the ${kind} "${clean(title)}"`;
    const create = ['issue', 'create', '--title', title, '--body', '', '--label', kind];
    if (now.labels.includes(kind)) ask(now, what, [create]);
    else ask(now, `makes the label ${kind} and ${what}`, [['label', 'create', kind], create]);
  }

  function onLine(line: string) {
    if (question) {
      if (line.toLowerCase() === 'yes') {
        void change(question.commands);
        question = undefined;
        return true;
      }
      cancel();
      return !line.startsWith('/');
    }

    const action = /^(take|drop|done)\s+#?(\d+)$/i.exec(line);
    const add = /^(bug|goal)\s+(\S.*)$/i.exec(line);
    if (!action && !add) return false;

    note = '';
    if (!list) app.hint('The list has to load first.');
    else if (action) askAction(list, action[1]!.toLowerCase(), Number(action[2]));
    else if (add) askNew(list, add[1]!.toLowerCase(), add[2]!);
    return true;
  }

  function onKey(key: Key) {
    if (key === 'back' && question) {
      cancel();
      return true;
    }
    if (key === 'up') pick(picked - 1);
    if (key === 'down') pick(picked + 1);
    return key === 'up' || key === 'down';
  }

  return { draw, load, onLine, onKey };
}
