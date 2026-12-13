import type { SessionUser } from '@tony/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import {
  changeEvents,
  checklistTasks,
  clientPendings,
  documents,
  itemNotes,
  itemStages,
  items,
  milestones,
  photos,
  projectAccess,
  projectLeaders,
  projects,
  zones,
} from '../db/schema.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';

export type Access = 'read' | 'write' | 'admin';
export type ProjectRow = typeof projects.$inferSelect;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID_RE.test(v);

const notFound = () => httpError(404, 'not_found', 'Não encontrado.');

/** Projeto que o usuário enxerga ou 404; sem o acesso pedido, 403. */
export async function loadProject(
  app: FastifyInstance,
  user: SessionUser,
  projectId: string,
  access: Access,
): Promise<ProjectRow> {
  if (!isUuid(projectId)) throw notFound();
  const { db } = app.deps;
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw notFound();

  let leads = false;
  if (user.role === 'leader') {
    const [row] = await db
      .select({ u: projectLeaders.userId })
      .from(projectLeaders)
      .where(and(eq(projectLeaders.projectId, projectId), eq(projectLeaders.userId, user.id)));
    leads = !!row;
    if (!leads) throw notFound();
  } else if (user.role === 'client') {
    const [row] = await db
      .select({ o: projectAccess.orgId })
      .from(projectAccess)
      .where(and(eq(projectAccess.projectId, projectId), eq(projectAccess.orgId, user.orgId)));
    if (!row) throw notFound();
  }

  const allowed =
    access === 'read' ? true : access === 'write' ? user.role === 'admin' || leads : user.role === 'admin';
  if (!allowed) throw httpError(403, 'forbidden', 'Sem permissão para esta ação.');
  return project;
}

export type ResourceKind =
  | 'zone' | 'item' | 'stage' | 'task' | 'note' | 'photo' | 'document' | 'milestone' | 'pending' | 'event';

/** Projeto dono do recurso; id malformado ou inexistente devolve null (a rota responde 404). */
export async function projectIdOf(db: Db, kind: ResourceKind, id: string): Promise<string | null> {
  if (kind === 'event') {
    if (!/^\d{1,18}$/.test(id)) return null;
  } else if (!isUuid(id)) return null;

  const pick = async (q: Promise<{ p: string | null }[]>) => (await q)[0]?.p ?? null;
  switch (kind) {
    case 'zone':
      return pick(db.select({ p: zones.projectId }).from(zones).where(eq(zones.id, id)));
    case 'item':
      return pick(db.select({ p: items.projectId }).from(items).where(eq(items.id, id)));
    case 'stage':
      return pick(
        db.select({ p: items.projectId }).from(itemStages).innerJoin(items, eq(items.id, itemStages.itemId)).where(eq(itemStages.id, id)),
      );
    case 'task':
      return pick(
        db.select({ p: items.projectId }).from(checklistTasks).innerJoin(items, eq(items.id, checklistTasks.itemId)).where(eq(checklistTasks.id, id)),
      );
    case 'note':
      return pick(
        db.select({ p: items.projectId }).from(itemNotes).innerJoin(items, eq(items.id, itemNotes.itemId)).where(eq(itemNotes.id, id)),
      );
    case 'photo':
      return pick(db.select({ p: photos.projectId }).from(photos).where(eq(photos.id, id)));
    case 'document':
      return pick(db.select({ p: documents.projectId }).from(documents).where(eq(documents.id, id)));
    case 'milestone':
      return pick(db.select({ p: milestones.projectId }).from(milestones).where(eq(milestones.id, id)));
    case 'pending':
      return pick(db.select({ p: clientPendings.projectId }).from(clientPendings).where(eq(clientPendings.id, id)));
    case 'event':
      return pick(db.select({ p: changeEvents.projectId }).from(changeEvents).where(eq(changeEvents.id, Number(id))));
  }
}

/** preHandler para rotas que não são de projeto. */
export function requireRole(...roles: SessionUser['role'][]) {
  return async (request: FastifyRequest): Promise<void> => {
    const user = requireUser(request);
    if (!roles.includes(user.role)) throw httpError(403, 'forbidden', 'Sem permissão para esta ação.');
  };
}
