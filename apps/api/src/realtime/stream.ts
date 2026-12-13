import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';

export const HEARTBEAT_MS = 25_000;

export async function streamRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/projects/:projectId/stream', async (request, reply) => {
    const user = requireUser(request);
    const { projectId } = z.object({ projectId: z.string() }).parse(request.params);
    await loadProject(app, user, projectId, 'read');

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('event: ready\ndata: {}\n\n');

    const unsubscribe = app.deps.bus.subscribe(projectId, (e) => {
      if (e.audience === 'internal' && user.role === 'client') return;
      const data: { type: string; itemId?: string } = { type: e.type };
      if (e.itemId) data.itemId = e.itemId;
      res.write(`event: change\ndata: ${JSON.stringify(data)}\n\n`);
    });
    const timer = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    const cleanup = () => {
      clearInterval(timer);
      unsubscribe();
    };
    request.raw.on('close', cleanup);
    res.on('close', cleanup);
  });
}
