import { PendingCreate, PendingRowOut, PendingUpdate } from '@tony/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { clientPendings } from '../db/schema.js';
import { httpError } from '../errors.js';
import { publishSafe } from '../realtime/bus.js';

const IdParams = z.object({ id: z.string() });
const ProjectParams = z.object({ projectId: z.string() });

const out = (p: typeof clientPendings.$inferSelect) => ({
  id: p.id,
  title: p.title,
  owner: p.owner,
  dueDate: p.dueDate,
  status: p.status,
  note: p.note,
});

export async function pendingRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;
  const notify = (projectId: string) => publishSafe(app, projectId, { type: 'pendings', audience: 'all' });
  const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

  r.post(
    '/api/projects/:projectId/pendings',
    { schema: { params: ProjectParams, body: PendingCreate, response: { 201: z.object({ pending: PendingRowOut }) } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'write');
      const { title, owner, dueDate, note } = request.body;
      const [row] = await db
        .insert(clientPendings)
        .values({ projectId: project.id, title, owner, dueDate, status: 'open', note: note ?? '' })
        .returning();
      await notify(project.id);
      return reply.status(201).send({ pending: out(row!) });
    },
  );

  r.patch(
    '/api/pendings/:id',
    { schema: { params: IdParams, body: PendingUpdate, response: { 200: z.object({ pending: PendingRowOut }) } } },
    async (request) => {
      const projectId = await projectIdOf(db, 'pending', request.params.id);
      if (!projectId) throw notFound();
      await loadProject(app, requireUser(request), projectId, 'write');
      const set: Record<string, unknown> = Object.fromEntries(
        Object.entries(request.body).filter(([, v]) => v !== undefined),
      );
      const row = await db.transaction(async (tx) => {
        const [current] = await tx.select().from(clientPendings).where(eq(clientPendings.id, request.params.id)).for('update');
        if (!current) return undefined;
        if (request.body.status === 'done' && current.status !== 'done') set.resolvedAt = app.deps.clock();
        if (request.body.status === 'open') set.resolvedAt = null;
        if (!Object.keys(set).length) return current;
        const [updated] = await tx.update(clientPendings).set(set).where(eq(clientPendings.id, request.params.id)).returning();
        return updated;
      });
      if (!row) throw notFound();
      await notify(projectId);
      return { pending: out(row) };
    },
  );

  r.delete('/api/pendings/:id', { schema: { params: IdParams, response: { 204: z.null() } } }, async (request, reply) => {
    const projectId = await projectIdOf(db, 'pending', request.params.id);
    if (!projectId) throw notFound();
    await loadProject(app, requireUser(request), projectId, 'write');
    await db.delete(clientPendings).where(eq(clientPendings.id, request.params.id));
    await notify(projectId);
    return reply.status(204).send(null);
  });
}
