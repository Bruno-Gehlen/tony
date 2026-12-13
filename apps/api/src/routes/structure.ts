import {
  ItemCreate,
  ItemRowOut,
  ItemUpdate,
  PlanningPut,
  PlanningResponse,
  StageTemplatesResponse,
  ZoneCreate,
  ZoneRowOut,
  ZoneUpdate,
} from '@tony/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, projectIdOf } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { itemStages, items, stageTemplates, zones } from '../db/schema.js';
import { httpError } from '../errors.js';
import { publishSafe } from '../realtime/bus.js';
import { applyPlanning, readPlanning } from '../services/planning.js';

const IdParams = z.object({ id: z.string() });
const ProjectParams = z.object({ projectId: z.string() });

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

const tagTaken = () => httpError(409, 'tag_taken', 'Já existe um item com esta tag neste projeto.');
const zoneCodeTaken = () => httpError(409, 'code_taken', 'Já existe uma zona com este código neste projeto.');
const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

export async function structureRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;
  const notify = (projectId: string) => publishSafe(app, projectId, { type: 'structure', audience: 'all' });

  r.get('/api/stage-templates', { schema: { response: { 200: StageTemplatesResponse } } }, async (request) => {
    requireUser(request);
    const rows = await db.select().from(stageTemplates).orderBy(asc(stageTemplates.key));
    return { templates: rows.map((t) => ({ key: t.key, name: t.name, stages: t.stages })) };
  });

  // ---- zonas ----
  r.post(
    '/api/projects/:projectId/zones',
    { schema: { params: ProjectParams, body: ZoneCreate, response: { 201: z.object({ zone: ZoneRowOut }) } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const { code, name } = request.body;
      let position = request.body.position;
      if (position === undefined) {
        const [m] = await db
          .select({ n: sql<number>`coalesce(max(${zones.position}), -1) + 1` })
          .from(zones)
          .where(eq(zones.projectId, project.id));
        position = Number(m!.n);
      }
      try {
        const [z0] = await db.insert(zones).values({ projectId: project.id, code, name, position }).returning();
        await notify(project.id);
        return reply.status(201).send({ zone: { id: z0!.id, code: z0!.code, name: z0!.name, position: z0!.position } });
      } catch (err) {
        if (isUniqueViolation(err)) throw zoneCodeTaken();
        throw err;
      }
    },
  );

  r.patch(
    '/api/zones/:id',
    { schema: { params: IdParams, body: ZoneUpdate, response: { 200: z.object({ zone: ZoneRowOut }) } } },
    async (request) => {
      const projectId = await projectIdOf(db, 'zone', request.params.id);
      if (!projectId) throw notFound();
      await loadProject(app, requireUser(request), projectId, 'admin');
      const set = { ...request.body };
      try {
        const [z0] = Object.keys(set).length
          ? await db.update(zones).set(set).where(eq(zones.id, request.params.id)).returning()
          : await db.select().from(zones).where(eq(zones.id, request.params.id));
        await notify(projectId);
        return { zone: { id: z0!.id, code: z0!.code, name: z0!.name, position: z0!.position } };
      } catch (err) {
        if (isUniqueViolation(err)) throw zoneCodeTaken();
        throw err;
      }
    },
  );

  r.delete(
    '/api/zones/:id',
    { schema: { params: IdParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const projectId = await projectIdOf(db, 'zone', request.params.id);
      if (!projectId) throw notFound();
      await loadProject(app, requireUser(request), projectId, 'admin');
      const [used] = await db.select({ id: items.id }).from(items).where(eq(items.zoneId, request.params.id)).limit(1);
      if (used) throw httpError(409, 'zone_not_empty', 'Mova ou exclua os itens desta zona antes.');
      try {
        await db.delete(zones).where(eq(zones.id, request.params.id));
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } };
        if (e.code === '23503' || e.cause?.code === '23503') {
          throw httpError(409, 'zone_not_empty', 'Mova ou exclua os itens desta zona antes.');
        }
        throw err;
      }
      await notify(projectId);
      return reply.status(204).send(null);
    },
  );

  // ---- itens ----
  const zoneInProject = async (zoneId: string, projectId: string) => {
    const pid = await projectIdOf(db, 'zone', zoneId);
    if (pid !== projectId) throw httpError(400, 'invalid', 'Dados inválidos.', { zoneId: 'Zona não encontrada neste projeto.' });
  };

  r.post(
    '/api/projects/:projectId/items',
    { schema: { params: ProjectParams, body: ItemCreate, response: { 201: z.object({ item: ItemRowOut }) } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const body = request.body;
      await zoneInProject(body.zoneId, project.id);
      const [tpl] = await db.select().from(stageTemplates).where(eq(stageTemplates.key, body.kind));
      if (!tpl) throw httpError(400, 'invalid', 'Dados inválidos.', { kind: 'Modelo de etapas não encontrado.' });
      const [dup] = await db
        .select({ id: items.id })
        .from(items)
        .where(and(eq(items.projectId, project.id), eq(items.tag, body.tag)));
      if (dup) throw tagTaken();
      let position = body.position;
      if (position === undefined) {
        const [m] = await db
          .select({ n: sql<number>`coalesce(max(${items.position}), -1) + 1` })
          .from(items)
          .where(eq(items.zoneId, body.zoneId));
        position = Number(m!.n);
      }
      try {
        const item = await db.transaction(async (tx) => {
          const [it] = await tx
            .insert(items)
            .values({
              projectId: project.id,
              zoneId: body.zoneId,
              tag: body.tag,
              name: body.name,
              kind: body.kind,
              weight: body.weight,
              position,
            })
            .returning();
          await tx.insert(itemStages).values(
            tpl.stages.map((s, idx) => ({
              itemId: it!.id,
              position: idx,
              name: s.name,
              weight: s.weight,
              percent: 0,
              visual: s.visual,
              isField: s.isField,
            })),
          );
          return it!;
        });
        await notify(project.id);
        return reply.status(201).send({ item: toItemOut(item) });
      } catch (err) {
        if (isUniqueViolation(err)) throw tagTaken();
        throw err;
      }
    },
  );

  r.patch(
    '/api/items/:id',
    { schema: { params: IdParams, body: ItemUpdate, response: { 200: z.object({ item: ItemRowOut }) } } },
    async (request) => {
      const projectId = await projectIdOf(db, 'item', request.params.id);
      if (!projectId) throw notFound();
      await loadProject(app, requireUser(request), projectId, 'admin');
      const set = { ...request.body };
      if (set.zoneId) await zoneInProject(set.zoneId, projectId);
      if (set.tag) {
        const [dup] = await db
          .select({ id: items.id })
          .from(items)
          .where(and(eq(items.projectId, projectId), eq(items.tag, set.tag), sql`${items.id} <> ${request.params.id}`));
        if (dup) throw tagTaken();
      }
      try {
        const [it] = Object.keys(set).length
          ? await db.update(items).set(set).where(eq(items.id, request.params.id)).returning()
          : await db.select().from(items).where(eq(items.id, request.params.id));
        await notify(projectId);
        return { item: toItemOut(it!) };
      } catch (err) {
        if (isUniqueViolation(err)) throw tagTaken();
        throw err;
      }
    },
  );

  r.delete(
    '/api/items/:id',
    { schema: { params: IdParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const projectId = await projectIdOf(db, 'item', request.params.id);
      if (!projectId) throw notFound();
      await loadProject(app, requireUser(request), projectId, 'admin');
      await db.delete(items).where(eq(items.id, request.params.id));
      await notify(projectId);
      return reply.status(204).send(null);
    },
  );

  // ---- planejamento ----
  r.get(
    '/api/projects/:projectId/planning',
    { schema: { params: ProjectParams, response: { 200: PlanningResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'write');
      return { contractDelivery: project.contractDelivery, items: await readPlanning(app, project.id) };
    },
  );

  r.put(
    '/api/projects/:projectId/planning',
    { schema: { params: ProjectParams, body: PlanningPut, response: { 204: z.null() } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      await applyPlanning(app, project.id, request.body);
      await notify(project.id);
      return reply.status(204).send(null);
    },
  );
}

function toItemOut(it: typeof items.$inferSelect) {
  return { id: it.id, zoneId: it.zoneId, tag: it.tag, name: it.name, kind: it.kind, weight: it.weight, position: it.position };
}
