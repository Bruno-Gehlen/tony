import { CurveResponse, FeedQuery, FeedResponse, ItemDetailResponse, OverviewResponse, todayInSaoPaulo } from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { buildCurve } from '../services/curve.js';
import { listFeed } from '../services/feed.js';
import { buildItemDetail, buildOverview } from '../services/overview.js';

const ProjectParams = z.object({ projectId: z.string() });
const IdParams = z.object({ id: z.string() });

export async function readingRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = app.deps;

  r.get(
    '/api/projects/:projectId/overview',
    { schema: { params: ProjectParams, response: { 200: OverviewResponse } } },
    async (request) => buildOverview(app, requireUser(request), request.params.projectId),
  );

  r.get(
    '/api/projects/:projectId/curve',
    { schema: { params: ProjectParams, response: { 200: CurveResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
      return buildCurve(db, project.id, todayInSaoPaulo(app.deps.clock()));
    },
  );

  r.get(
    '/api/projects/:projectId/feed',
    { schema: { params: ProjectParams, querystring: FeedQuery, response: { 200: FeedResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
      const { before, limit } = request.query;
      return listFeed(db, project.id, { before: before ? new Date(before) : undefined, limit, storage: app.deps.storage });
    },
  );

  r.get(
    '/api/items/:id',
    { schema: { params: IdParams, response: { 200: ItemDetailResponse } } },
    async (request) => buildItemDetail(app, requireUser(request), request.params.id),
  );
}
