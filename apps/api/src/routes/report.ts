import { ReportPeriodsResponse, todayInSaoPaulo } from '@tony/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';
import { safe } from '../export/filename.js';
import { buildReportData } from '../report/data.js';
import { loadFontCss } from '../report/fonts.js';
import { renderReportHtml, reportFooterTemplate } from '../report/html.js';
import { ReportBusyError } from '../report/pdf.js';
import { defaultPeriod, periodFileTag, reportMonths } from '../report/period.js';
import { firstSnapshotDate } from '../services/snapshots.js';

const ProjectParams = z.object({ projectId: z.string() });
const PdfQuery = z.object({ periodo: z.string().default('') });

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    '/api/projects/:projectId/report/periods',
    { schema: { params: ProjectParams, response: { 200: ReportPeriodsResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'read');
      const today = todayInSaoPaulo(app.deps.clock());
      const months = reportMonths(project.contractDate, await firstSnapshotDate(app.deps.db, project.id), today);
      return { months, default: defaultPeriod(months, today) };
    },
  );

  r.get(
    '/api/projects/:projectId/report.pdf',
    { schema: { params: ProjectParams, querystring: PdfQuery } },
    async (request, reply) => {
      const data = await buildReportData(app, requireUser(request), request.params.projectId, request.query.periodo);
      const html = renderReportHtml(data, await loadFontCss());
      let pdf: Buffer;
      try {
        pdf = await app.deps.pdf.render(html, { footerTemplate: reportFooterTemplate(data) });
      } catch (err) {
        if (err instanceof ReportBusyError) {
          throw httpError(503, 'report_busy', 'Muitos relatórios sendo gerados agora; tente de novo em alguns segundos.');
        }
        throw err;
      }
      const filename = `UTM-${safe(data.project.code)}-relatorio-${periodFileTag(data.period)}.pdf`;
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(pdf);
    },
  );
}
