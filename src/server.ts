import http from 'node:http';
import type { createParty } from './party.js';
import { verifySignature } from './signature.js';

const MAX_SIZE = 5 * 1024 * 1024;

export type Push = {
  repo: string;
  branch: string;
  pusher: string;
  commits: number;
  message: string;
  fullName: string;
  before: string;
  after: string;
};

type Party = ReturnType<typeof createParty>;

function handleParty(party: Party, req: http.IncomingMessage, res: http.ServerResponse) {
  function reply(status: number, data: unknown) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }

  const who = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress);
  const answer = party.checkCode(String(req.headers['x-party-code'] ?? ''), who);
  if (answer === 'locked') return reply(429, { error: 'too many wrong codes, wait a minute' });
  if (answer === 'wrong') return reply(401, { error: 'wrong code' });

  const url = new URL(req.url ?? '', 'http://localhost');
  const user = url.searchParams.get('user') ?? '';

  if (req.method === 'GET' && url.pathname === '/party/tags') {
    return reply(200, party.freeTags(user));
  }

  if (req.method === 'POST' && url.pathname === '/party/join') {
    const tag = url.searchParams.get('tag') ?? '';
    if (!user || !party.join(user, tag)) return reply(409, { error: 'that tag is not free' });
    return reply(200, { joined: true });
  }

  if (req.method === 'GET' && url.pathname === '/party/people') {
    return reply(200, party.people());
  }

  if (req.method === 'GET' && url.pathname === '/party/branches') {
    return reply(200, party.listBranches());
  }

  if (req.method === 'GET' && url.pathname === '/party/alerts') {
    const seen = Number(url.searchParams.get('after')) || 0;
    return reply(200, party.alerts.slice(seen));
  }

  reply(404, { error: 'not found' });
}

type Options = { secret: string; onPush: (push: Push) => Promise<void>; party?: Party };

export function createWebhookServer({ secret, onPush, party }: Options) {
  const server = http.createServer(async (req, res) => {
    function reply(status: number, text: string) {
      res.statusCode = status;
      res.end(text);
    }

    if (req.method === 'GET' && req.url === '/health') return reply(200, 'ok');
    if (party && req.url?.startsWith('/party/')) return handleParty(party, req, res);
    if (req.method !== 'POST' || req.url !== '/webhook/github') return reply(404, 'not found');

    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_SIZE) return reply(413, 'too big');
        chunks.push(chunk);
      }

      const body = Buffer.concat(chunks);
      const signature = req.headers['x-hub-signature-256'] as string | undefined;
      if (!verifySignature(secret, body, signature)) {
        return reply(401, 'bad signature');
      }

      if (req.headers['x-github-event'] !== 'push') return reply(200, 'ignored');

      const data = JSON.parse(body.toString());

      reply(202, 'playing');
      await onPush({
        repo: data.repository?.name ?? 'unknown repo',
        branch: data.ref?.replace(/^refs\/(heads|tags)\//, '') ?? '',
        pusher: data.pusher?.name ?? '',
        commits: data.commits?.length ?? 0,
        message: data.head_commit?.message.split('\n')[0] ?? '',
        fullName: data.repository?.full_name ?? '',
        before: data.before ?? '',
        after: data.after ?? '',
      });
    } catch (err) {
      console.error((err as Error).message);
      if (!res.writableEnded) reply(500, 'server error');
    }
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  return server;
}