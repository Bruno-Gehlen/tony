import { MilestoneCreate, MilestoneRowOut, MilestoneUpdate } from '@tony/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { milestones } from '../db/schema.js';
import { httpError } from '../errors.js';
import { publishSafe } from '../realtime/bus.js';

const IdParams = z.object({ id: z.string() });
const ProjectParams = z.object({ projectId: z.string() });
const LEADER_FIELDS = new Set(['forecastDate', 'actualDate', 'note']);

const out = (m: typeof milestones.$inferSelect) => ({
  id: m.id,
  name: m.name,
  plannedDate: m.plannedDate,
  forecastDate: m.forecastDate,
  actualDate: m.actualDate,
  note: m.note,
  position: m.position,
});

export async function milestoneRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;
  const notify = (projectId: string) => publishSafe(app, projectId, { type: 'milestones', audience: 'all' });
  const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

  r.post(
    '/api/projects/:projectId/milestones',
    { schema: { params: ProjectParams, body: MilestoneCreate, response: { 201: z.object({ milestone: MilestoneRowOut }) } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const { name, plannedDate, note } = request.body;
      let position = request.body.position;
      if (position === undefined) {
        const [m] = await db
          .select({ n: sql<number>`coalesce(max(${milestones.position}), -1) + 1` })
          .from(milestones)
          .where(eq(milestones.projectId, project.id));
        position = Number(m!.n);
      }
      const [row] = await db
        .insert(milestones)
        .values({ projectId: project.id, name, plannedDate, note: note ?? '', position })
        .returning();
      await notify(project.id);
      return reply.status(201).send({ milestone: out(row!) });
    },
  );

  r.patch(
    '/api/milestones/:id',
    { schema: { params: IdParams, body: MilestoneUpdate, response: { 200: z.object({ milestone: MilestoneRowOut }) } } },
    async (request) => {
      const projectId = await projectIdOf(db, 'milestone', request.params.id);
      if (!projectId) throw notFound();
      const user = requireUser(request);
      await loadProject(app, user, projectId, 'write');
      const set = Object.fromEntries(Object.entries(request.body).filter(([, v]) => v !== undefined));
      if (user.role !== 'admin' && Object.keys(set).some((k) => !LEADER_FIELDS.has(k))) {
        throw httpError(403, 'forbidden', 'Só o administrador altera nome, ordem e data planejada.');
      }
      const [row] = Object.keys(set).length
        ? await db.update(milestones).set(set).where(eq(milestones.id, request.params.id)).returning()
        : await db.select().from(milestones).where(eq(milestones.id, request.params.id));
      if (!row) throw notFound();
      await notify(projectId);
      return { milestone: out(row) };
    },
  );

  r.delete('/api/milestones/:id', { schema: { params: IdParams, response: { 204: z.null() } } }, async (request, reply) => {
    const projectId = await projectIdOf(db, 'milestone', request.params.id);
    if (!projectId) throw notFound();
    await loadProject(app, requireUser(request), projectId, 'admin');
    await db.delete(milestones).where(eq(milestones.id, request.params.id));
    await notify(projectId);
    return reply.status(204).send(null);
  });
}
