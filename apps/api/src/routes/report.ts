import { todayInSaoPaulo } from '@tony/shared';
import { eq, min } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { progressSnapshots } from '../db/schema.js';
import { defaultPeriod, reportMonths } from '../report/period.js';

const ProjectParams = z.object({ projectId: z.string() });

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/api/projects/:projectId/report/periods', { schema: { params: ProjectParams } }, async (request) => {
    const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
    const today = todayInSaoPaulo(app.deps.clock());
    const [first] = await app.deps.db
      .select({ d: min(progressSnapshots.date) })
      .from(progressSnapshots)
      .where(eq(progressSnapshots.projectId, project.id));
    const months = reportMonths(project.contractDate, first?.d ?? null, today);
    return { months, default: defaultPeriod(months, today) };
  });
}
