import { todayInSaoPaulo } from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { defaultPeriod, reportMonths } from '../report/period.js';
import { firstSnapshotDate } from '../services/snapshots.js';

const ProjectParams = z.object({ projectId: z.string() });

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/api/projects/:projectId/report/periods', { schema: { params: ProjectParams } }, async (request) => {
    const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
    const today = todayInSaoPaulo(app.deps.clock());
    const months = reportMonths(project.contractDate, await firstSnapshotDate(app.deps.db, project.id), today);
    return { months, default: defaultPeriod(months, today) };
  });
}
