import { TAGS } from '../party/party.js';
import { clean } from '../commands/push.js';
import type { App, Key, Section } from './section.js';
import { ago, bold, dim, short } from './text.js';

function same(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

export function createTeams(app: App): Section {
  let top = 0;

  function memberRows(width: number) {
    const { user, host, members } = app.live();
    if (members.length === 0) return [dim('No member list yet.')];

    const names = members.map(({ name }) => {
      const typed = [user, host].find((one) => same(one, name)) ?? name;
      return short(clean(typed), width - 32);
    });
    const longest = Math.max(...names.map((name) => name.length));

    const rows = members.map(({ name, tag }, i) => {
      const roles: string[] = [];
      if (same(name, user)) roles.push('you');
      if (same(name, host)) roles.push('host');
      const role = roles.join(', ') || 'member';
      const sound = TAGS.find(({ id }) => id === tag)?.name ?? '';
      return ` ${names[i]!.padEnd(longest)}   ${role.padEnd(9)}   ${sound}`;
    });
    return [`${members.length} of ${TAGS.length} members`, '', ...rows];
  }

  function alertRows(width: number, height: number) {
    const { alerts } = app.live();
    if (alerts.length === 0) return [dim(' Nothing yet.')];

    const fits = Math.max(Math.floor(height / 2), 0);
    top = Math.min(top, Math.max(alerts.length - fits, 0));
    const shown = [...alerts].reverse().slice(top, top + fits);
    const titles = shown.map(({ title }) => short(clean(title), width - 7));
    const longest = Math.max(...titles.map((title) => title.length));

    return shown.flatMap(({ details, message, time }, i) => {
      const about = [details, message].filter(Boolean).join(' · ');
      return [
        ` ${titles[i]!.padEnd(longest)}   ${ago(time).padStart(3)}`,
        dim(` ${short(clean(about), width - 1)}`),
      ];
    });
  }

  function draw(width: number, height: number) {
    const { ready, hosting, host, code, repo } = app.live();
    if (!ready || !host) {
      return [bold('Teams'), '', 'No party yet.', 'Press Esc to go home and start or join one.'].slice(0, height);
    }

    let rows = [bold('Teams'), ''];
    if (hosting) rows.push(`Party code   ${bold(`${code.slice(0, 3)} ${code.slice(3)}`)}`);
    if (repo) rows.push(`Watching     ${repo}`);
    rows.push(...memberRows(width), '', bold('What happened'));
    if (height < 16) rows = rows.filter(Boolean);

    return [...rows, ...alertRows(width, height - rows.length)].slice(0, height);
  }

  function onKey(key: Key) {
    if (key !== 'up' && key !== 'down') return false;
    top = Math.max(top + (key === 'down' ? 1 : -1), 0);
    return true;
  }

  return { draw, onKey };
}