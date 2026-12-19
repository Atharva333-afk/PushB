import http from 'node:http';
import { verifySignature } from './signature.js';

const MAX_SIZE = 5 * 1024 * 1024;

export function createWebhookServer({ secret, onPush }: { secret: string; onPush: () => Promise<void> }) {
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

      const signature = req.headers['x-hub-signature-256'] as string | undefined;
      if (!verifySignature(secret, Buffer.concat(chunks), signature)) {
        return reply(401, 'bad signature');
      }

      if (req.headers['x-github-event'] !== 'push') return reply(200, 'ignored');

      reply(202, 'playing');
      await onPush();
    } catch (err) {
      console.error((err as Error).message);
      if (!res.writableEnded) reply(500, 'server error');
    }
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  return server;
}

#test check
