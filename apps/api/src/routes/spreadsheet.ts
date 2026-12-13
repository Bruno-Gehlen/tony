import { todayInSaoPaulo } from '@tony/shared';
import multipart from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { httpError } from '../errors.js';
import { buildPlanningTemplate, parsePlanningFile } from '../export/planning-io.js';
import { buildProjectWorkbook } from '../export/xlsx.js';
import { buildOverview } from '../services/overview.js';
import { applyPlanning, readPlanning } from '../services/planning.js';

const ProjectParams = z.object({ projectId: z.string() });
const ImportQuery = z.object({ apply: z.enum(['0', '1']).default('0') });
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_BYTES = 5 * 1024 * 1024;

export async function spreadsheetRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  await app.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1 } });

  r.get('/api/projects/:projectId/export.xlsx', { schema: { params: ProjectParams } }, async (request, reply) => {
    const user = requireUser(request);
    const overview = await buildOverview(app, user, request.params.projectId);
    const buf = await buildProjectWorkbook(overview);
    const today = todayInSaoPaulo(app.deps.clock());
    return reply
      .header('Content-Type', XLSX_TYPE)
      .header('Content-Disposition', `attachment; filename="UTM-${overview.project.code}-${today}.xlsx"`)
      .send(buf);
  });

  r.get('/api/projects/:projectId/planning/template.xlsx', { schema: { params: ProjectParams } }, async (request, reply) => {
    const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
    const buf = await buildPlanningTemplate(await readPlanning(app, project.id));
    return reply
      .header('Content-Type', XLSX_TYPE)
      .header('Content-Disposition', `attachment; filename="UTM-${project.code}-planejamento.xlsx"`)
      .send(buf);
  });

  r.post(
    '/api/projects/:projectId/planning/import',
    { schema: { params: ProjectParams, querystring: ImportQuery } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      if (!request.isMultipart()) throw httpError(400, 'invalid_file', 'Envie um arquivo .xlsx ou .csv.');
      const file = await request.file();
      if (!file) throw httpError(400, 'invalid_file', 'Envie um arquivo .xlsx ou .csv.');
      if (!/\.(xlsx|csv)$/i.test(file.filename)) {
        file.file.resume();
        throw httpError(400, 'invalid_file', 'Use um arquivo .xlsx ou .csv.');
      }
      const buf = await file.toBuffer();
      if (file.file.truncated) throw httpError(413, 'file_too_large', 'O arquivo passa de 5 MB.');

      let parsed;
      try {
        parsed = await parsePlanningFile(buf, file.filename, await readPlanning(app, project.id));
      } catch {
        throw httpError(400, 'invalid_file', 'Não foi possível ler o arquivo. Use o modelo baixado do sistema.');
      }
      const { payload, changes, errors } = parsed;
      if (errors.length) {
        return reply.status(400).send({
          error: { code: 'invalid_file', message: 'A planilha tem linhas com problema. Nada foi gravado.' },
          changes,
          errors,
        });
      }
      if (request.query.apply === '1') {
        await applyPlanning(app, project.id, payload);
        await app.deps.bus.publish(project.id, { type: 'structure', audience: 'all' });
      }
      return { changes, errors };
    },
  );
}
