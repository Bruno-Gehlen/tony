import {
  OrgCreate,
  OrgOut,
  OrgUpdate,
  ProjectAccessBody,
  ProjectCreate,
  ProjectDetailResponse,
  ProjectLeadersBody,
  ProjectListResponse,
  ProjectOut,
  ProjectUpdate,
  UserCreate,
  UserOut,
  UserUpdate,
} from '@tony/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject, isUuid, requireRole } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { deleteUserSessions } from '../auth/sessions.js';
import { sendInvite } from '../auth/tokens.js';
import {
  documents,
  organizations,
  photos,
  projectAccess,
  projectLeaders,
  projects,
  users,
  zones,
} from '../db/schema.js';
import { httpError } from '../errors.js';
import { deleteStorageObjects } from '../services/photos.js';

const IdParams = z.object({ id: z.string() });
const ProjectParams = z.object({ projectId: z.string() });
const adminOnly = { preHandler: requireRole('admin') };

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

const toUserOut = (u: typeof users.$inferSelect) => ({
  id: u.id,
  orgId: u.orgId,
  name: u.name,
  email: u.email,
  role: u.role,
  jobTitle: u.jobTitle,
  active: u.active,
  hasPassword: u.passwordHash !== null,
});

const toProjectOut = (p: typeof projects.$inferSelect) => ({
  id: p.id,
  code: p.code,
  name: p.name,
  city: p.city,
  state: p.state,
  contractDate: p.contractDate,
  contractDelivery: p.contractDelivery,
  status: p.status,
  showDemoModel: p.showDemoModel,
  signerName: p.signerName,
  signerRole: p.signerRole,
  signerRegistry: p.signerRegistry,
});

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;

  // ---- organizações ----
  r.get('/api/orgs', { ...adminOnly, schema: { response: { 200: z.object({ orgs: z.array(OrgOut) }) } } }, async () => {
    const rows = await db.select().from(organizations).orderBy(asc(organizations.name));
    return { orgs: rows.map((o) => ({ id: o.id, name: o.name, kind: o.kind, cnpj: o.cnpj })) };
  });

  r.post(
    '/api/orgs',
    { ...adminOnly, schema: { body: OrgCreate, response: { 201: z.object({ org: OrgOut }) } } },
    async (request, reply) => {
      const [o] = await db
        .insert(organizations)
        .values({ name: request.body.name, kind: request.body.kind, cnpj: request.body.cnpj ?? null })
        .returning();
      return reply.status(201).send({ org: { id: o!.id, name: o!.name, kind: o!.kind, cnpj: o!.cnpj } });
    },
  );

  r.patch(
    '/api/orgs/:id',
    { ...adminOnly, schema: { params: IdParams, body: OrgUpdate, response: { 200: z.object({ org: OrgOut }) } } },
    async (request) => {
      if (!isUuid(request.params.id)) throw httpError(404, 'not_found', 'Não encontrado.');
      const set = { ...request.body };
      const [o] = Object.keys(set).length
        ? await db.update(organizations).set(set).where(eq(organizations.id, request.params.id)).returning()
        : await db.select().from(organizations).where(eq(organizations.id, request.params.id));
      if (!o) throw httpError(404, 'not_found', 'Não encontrado.');
      return { org: { id: o.id, name: o.name, kind: o.kind, cnpj: o.cnpj } };
    },
  );

  // ---- usuários ----
  r.get(
    '/api/users',
    {
      ...adminOnly,
      schema: { querystring: z.object({ orgId: z.string().optional() }), response: { 200: z.object({ users: z.array(UserOut) }) } },
    },
    async (request) => {
      const { orgId } = request.query;
      if (orgId !== undefined && !isUuid(orgId)) return { users: [] };
      const rows = await db
        .select()
        .from(users)
        .where(orgId ? eq(users.orgId, orgId) : undefined)
        .orderBy(asc(users.name));
      return { users: rows.map(toUserOut) };
    },
  );

  r.post(
    '/api/users',
    { ...adminOnly, schema: { body: UserCreate, response: { 201: z.object({ user: UserOut }) } } },
    async (request, reply) => {
      const body = request.body;
      const [org] = await db.select().from(organizations).where(eq(organizations.id, body.orgId));
      if (!org) throw httpError(400, 'invalid', 'Dados inválidos.', { orgId: 'Organização não encontrada.' });
      const wanted = body.role === 'client' ? 'client' : 'factory';
      if (org.kind !== wanted) {
        throw httpError(400, 'invalid', 'Dados inválidos.', {
          role:
            body.role === 'client'
              ? 'Cliente precisa pertencer a uma organização cliente.'
              : 'Administrador e líder precisam pertencer à fábrica.',
        });
      }
      const email = body.email.trim().toLowerCase();
      const [dup] = await db.select({ id: users.id }).from(users).where(eq(sql`lower(${users.email})`, email));
      if (dup) throw httpError(409, 'email_taken', 'Já existe um usuário com este e-mail.');

      let user: typeof users.$inferSelect;
      try {
        [user] = (await db
          .insert(users)
          .values({ orgId: body.orgId, name: body.name, email, role: body.role, jobTitle: body.jobTitle ?? null })
          .returning()) as [typeof users.$inferSelect];
      } catch (err) {
        if (isUniqueViolation(err)) throw httpError(409, 'email_taken', 'Já existe um usuário com este e-mail.');
        throw err;
      }
      await sendInvite(app.deps, user);
      return reply.status(201).send({ user: toUserOut(user) });
    },
  );

  r.patch(
    '/api/users/:id',
    { ...adminOnly, schema: { params: IdParams, body: UserUpdate, response: { 200: z.object({ user: UserOut }) } } },
    async (request) => {
      if (!isUuid(request.params.id)) throw httpError(404, 'not_found', 'Não encontrado.');
      // Só admin chega aqui e o papel não muda por esta rota: barrar a autodesativação garante
      // que sempre reste ao menos um administrador ativo.
      if (request.body.active === false && request.params.id === requireUser(request).id) {
        throw httpError(400, 'self_deactivate', 'Você não pode desativar a própria conta.');
      }
      const set = { ...request.body };
      const [u] = Object.keys(set).length
        ? await db.update(users).set(set).where(eq(users.id, request.params.id)).returning()
        : await db.select().from(users).where(eq(users.id, request.params.id));
      if (!u) throw httpError(404, 'not_found', 'Não encontrado.');
      if (request.body.active === false) await deleteUserSessions(db, u.id);
      return { user: toUserOut(u) };
    },
  );

  r.post(
    '/api/users/:id/resend-invite',
    { ...adminOnly, schema: { params: IdParams, response: { 204: z.null() } } },
    async (request, reply) => {
      if (!isUuid(request.params.id)) throw httpError(404, 'not_found', 'Não encontrado.');
      const [u] = await db.select().from(users).where(eq(users.id, request.params.id));
      if (!u) throw httpError(404, 'not_found', 'Não encontrado.');
      if (!u.active) throw httpError(400, 'inactive', 'Usuário desativado.');
      await sendInvite(app.deps, u);
      return reply.status(204).send(null);
    },
  );

  // ---- projetos ----
  r.get('/api/projects', { schema: { response: { 200: ProjectListResponse } } }, async (request) => {
    const user = requireUser(request);
    const cols = {
      id: projects.id,
      code: projects.code,
      name: projects.name,
      city: projects.city,
      state: projects.state,
      status: projects.status,
    };
    let rows;
    if (user.role === 'admin') {
      rows = await db.select(cols).from(projects).orderBy(asc(projects.code));
    } else if (user.role === 'leader') {
      rows = await db
        .select(cols)
        .from(projects)
        .innerJoin(projectLeaders, eq(projectLeaders.projectId, projects.id))
        .where(eq(projectLeaders.userId, user.id))
        .orderBy(asc(projects.code));
    } else {
      rows = await db
        .select(cols)
        .from(projects)
        .innerJoin(projectAccess, eq(projectAccess.projectId, projects.id))
        .where(eq(projectAccess.orgId, user.orgId))
        .orderBy(asc(projects.code));
    }
    return { projects: rows };
  });

  r.post(
    '/api/projects',
    { ...adminOnly, schema: { body: ProjectCreate, response: { 201: z.object({ project: ProjectOut }) } } },
    async (request, reply) => {
      const [dup] = await db.select({ id: projects.id }).from(projects).where(eq(projects.code, request.body.code));
      if (dup) throw httpError(409, 'code_taken', 'Já existe um projeto com este código.');
      try {
        const [p] = await db.insert(projects).values(request.body).returning();
        return reply.status(201).send({ project: toProjectOut(p!) });
      } catch (err) {
        if (isUniqueViolation(err)) throw httpError(409, 'code_taken', 'Já existe um projeto com este código.');
        throw err;
      }
    },
  );

  r.get(
    '/api/projects/:projectId',
    { schema: { params: ProjectParams, response: { 200: ProjectDetailResponse } } },
    async (request) => {
      const user = requireUser(request);
      const project = await loadProject(app, user, request.params.projectId, 'read');
      const zoneRows = await db
        .select({ id: zones.id, code: zones.code, name: zones.name, position: zones.position })
        .from(zones)
        .where(eq(zones.projectId, project.id))
        .orderBy(asc(zones.position));
      const leaders = await db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(projectLeaders)
        .innerJoin(users, eq(users.id, projectLeaders.userId))
        .where(and(eq(projectLeaders.projectId, project.id), eq(users.active, true)))
        .orderBy(asc(users.name));
      const accessOrgs = await db
        .select({ id: organizations.id, name: organizations.name })
        .from(projectAccess)
        .innerJoin(organizations, eq(organizations.id, projectAccess.orgId))
        .where(
          user.role === 'client'
            ? and(eq(projectAccess.projectId, project.id), eq(projectAccess.orgId, user.orgId))
            : eq(projectAccess.projectId, project.id),
        )
        .orderBy(asc(organizations.name));
      return { project: toProjectOut(project), zones: zoneRows, leaders, accessOrgs };
    },
  );

  r.patch(
    '/api/projects/:projectId',
    { schema: { params: ProjectParams, body: ProjectUpdate, response: { 200: z.object({ project: ProjectOut }) } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const { signerName, signerRole, signerRegistry, ...rest } = request.body;
      const set: Partial<typeof projects.$inferInsert> = { ...rest };
      // '' limpa o campo (grava null)
      if (signerName !== undefined) set.signerName = signerName || null;
      if (signerRole !== undefined) set.signerRole = signerRole || null;
      if (signerRegistry !== undefined) set.signerRegistry = signerRegistry || null;
      if (set.code && set.code !== project.code) {
        const [dup] = await db.select({ id: projects.id }).from(projects).where(eq(projects.code, set.code));
        if (dup) throw httpError(409, 'code_taken', 'Já existe um projeto com este código.');
      }
      if (!Object.keys(set).length) return { project: toProjectOut(project) };
      const [p] = await db.update(projects).set(set).where(eq(projects.id, project.id)).returning();
      return { project: toProjectOut(p!) };
    },
  );

  // Exclui o projeto e tudo o que é dele (zonas, itens, planejamento, histórico, fotos, documentos, acessos).
  // Os arquivos saem do armazenamento só depois que o banco confirmou a exclusão.
  r.delete(
    '/api/projects/:projectId',
    { schema: { params: ProjectParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const keys = await db.transaction(async (tx) => {
        const photoKeys = await tx
          .select({ o: photos.originalKey, t: photos.thumbKey, m: photos.mediumKey })
          .from(photos)
          .where(eq(photos.projectId, project.id));
        const docKeys = await tx
          .select({ k: documents.storageKey })
          .from(documents)
          .where(eq(documents.projectId, project.id));
        await tx.delete(projects).where(eq(projects.id, project.id));
        return [
          ...photoKeys.flatMap((p) => [p.o, p.t, p.m]),
          ...docKeys.map((d) => d.k),
        ].filter((k): k is string => !!k);
      });
      await deleteStorageObjects(app, keys);
      return reply.code(204).send(null);
    },
  );

  r.put(
    '/api/projects/:projectId/leaders',
    { schema: { params: ProjectParams, body: ProjectLeadersBody, response: { 204: z.null() } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const ids = [...new Set(request.body.userIds)];
      if (ids.length) {
        const found = await db
          .select({ id: users.id })
          .from(users)
          .where(and(inArray(users.id, ids), eq(users.role, 'leader')));
        if (found.length !== ids.length) {
          throw httpError(400, 'invalid', 'Dados inválidos.', { userIds: 'Todos devem ser líderes cadastrados.' });
        }
      }
      await db.transaction(async (tx) => {
        await tx.delete(projectLeaders).where(eq(projectLeaders.projectId, project.id));
        if (ids.length) await tx.insert(projectLeaders).values(ids.map((userId) => ({ projectId: project.id, userId })));
      });
      return reply.status(204).send(null);
    },
  );

  r.put(
    '/api/projects/:projectId/access',
    { schema: { params: ProjectParams, body: ProjectAccessBody, response: { 204: z.null() } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const ids = [...new Set(request.body.orgIds)];
      if (ids.length) {
        const found = await db
          .select({ id: organizations.id })
          .from(organizations)
          .where(and(inArray(organizations.id, ids), eq(organizations.kind, 'client')));
        if (found.length !== ids.length) {
          throw httpError(400, 'invalid', 'Dados inválidos.', { orgIds: 'Todas devem ser organizações cliente.' });
        }
      }
      await db.transaction(async (tx) => {
        await tx.delete(projectAccess).where(eq(projectAccess.projectId, project.id));
        if (ids.length) await tx.insert(projectAccess).values(ids.map((orgId) => ({ projectId: project.id, orgId })));
      });
      return reply.status(204).send(null);
    },
  );
}
