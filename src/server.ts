import http from 'node:http';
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

export function createWebhookServer({ secret, onPush }: { secret: string; onPush: (push: Push) => Promise<void> }) {
  const server = http.createServer(async (req, res) => {
    function reply(status: number, text: string) {
      res.statusCode = status;
      res.end(text);
    }

    if (req.method === 'GET' && req.url === '/health') return reply(200, 'ok');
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
        message: data.head_commit?.message.split('\n')[0] ?? '', fullName: data.repository?.full_name??'',
		before: data.before ?? '',
		after: data.after ??'',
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