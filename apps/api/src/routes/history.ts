import { EventsResponse, HistoryResponse } from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';
import { listItemHistory, restoreEvent, undoEvent } from '../services/history.js';

const IdParams = z.object({ id: z.string() });
const eventsOut = (rows: { id: number; field: string; before: unknown; after: unknown }[]) =>
  rows.map((e) => ({ id: e.id, field: e.field, before: e.before, after: e.after }));

export async function historyRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;

  const authorize = async (user: Parameters<typeof loadProject>[1], kind: 'event' | 'item', id: string) => {
    const projectId = await projectIdOf(db, kind, id);
    if (!projectId) throw httpError(404, 'not_found', 'Não encontrado.');
    await loadProject(app, user, projectId, 'write');
  };

  r.post('/api/events/:id/undo', { schema: { params: IdParams, response: { 200: EventsResponse } } }, async (request) => {
    const user = requireUser(request);
    await authorize(user, 'event', request.params.id);
    const { events } = await undoEvent(app, user, Number(request.params.id));
    return { events: eventsOut(events) };
  });

  r.post('/api/events/:id/restore', { schema: { params: IdParams, response: { 200: EventsResponse } } }, async (request) => {
    const user = requireUser(request);
    await authorize(user, 'event', request.params.id);
    const { events } = await restoreEvent(app, user, Number(request.params.id));
    return { events: eventsOut(events) };
  });

  r.get('/api/items/:id/history', { schema: { params: IdParams, response: { 200: HistoryResponse } } }, async (request) => {
    const user = requireUser(request);
    await authorize(user, 'item', request.params.id);
    return { history: await listItemHistory(db, request.params.id) };
  });
}
