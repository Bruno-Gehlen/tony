import { BaselineResponse, todayInSaoPaulo } from '@tony/shared';
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loadProject } from '../access/guard.js';
import { requireUser } from '../auth/plugin.js';
import { progressSnapshots } from '../db/schema.js';
import { httpError } from '../errors.js';

const Body = z.object({
  months: z
    .array(
      z.object({
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use o formato AAAA-MM.'),
        percent: z.number().min(0, 'Use um valor entre 0 e 100.').max(100, 'Use um valor entre 0 e 100.'),
      }),
    )
    .max(120),
});

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function nextMonthStart(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

export async function baselineRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db, clock } = app.deps;

  r.get(
    '/api/projects/:projectId/baseline',
    { schema: { params: z.object({ projectId: z.string() }), response: { 200: BaselineResponse } } },
    async (request) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const rows = await db
        .select({ date: progressSnapshots.date, actual: progressSnapshots.actual })
        .from(progressSnapshots)
        .where(
          and(
            eq(progressSnapshots.projectId, project.id),
            eq(progressSnapshots.scope, 'project'),
            eq(progressSnapshots.source, 'manual'),
          ),
        )
        .orderBy(asc(progressSnapshots.date));
      // O PUT sempre grava `actual`; um nulo aqui não vem do histórico manual.
      return { months: rows.flatMap((r) => (r.actual === null ? [] : [{ month: r.date.slice(0, 7), percent: r.actual }])) };
    },
  );

  r.put(
    '/api/projects/:projectId/baseline',
    { schema: { params: z.object({ projectId: z.string() }), body: Body, response: { 204: z.null() } } },
    async (request, reply) => {
      const project = await loadProject(app, requireUser(request), request.params.projectId, 'admin');
      const { months } = request.body;
      const currentMonth = todayInSaoPaulo(clock()).slice(0, 7);

      const fields: Record<string, string> = {};
      const seen = new Set<string>();
      for (const [i, { month }] of months.entries()) {
        if (month >= currentMonth) {
          fields[`months.${i}`] = 'Só meses anteriores ao atual.';
        } else if (seen.has(month)) {
          fields[`months.${i}`] = 'Mês repetido.';
        } else {
          const [auto] = await db
            .select({ d: progressSnapshots.date })
            .from(progressSnapshots)
            .where(
              and(
                eq(progressSnapshots.projectId, project.id),
                eq(progressSnapshots.scope, 'project'),
                eq(progressSnapshots.source, 'auto'),
                gte(progressSnapshots.date, `${month}-01`),
                lt(progressSnapshots.date, nextMonthStart(month)),
              ),
            )
            .limit(1);
          if (auto) fields[`months.${i}`] = `Já há registro automático em ${month.slice(5)}/${month.slice(0, 4)}.`;
        }
        seen.add(month);
      }
      if (Object.keys(fields).length) {
        throw httpError(400, 'validation', 'Revise os meses informados.', fields);
      }

      await db.transaction(async (tx) => {
        await tx
          .delete(progressSnapshots)
          .where(
            and(
              eq(progressSnapshots.projectId, project.id),
              eq(progressSnapshots.scope, 'project'),
              eq(progressSnapshots.source, 'manual'),
            ),
          );
        if (months.length) {
          await tx.insert(progressSnapshots).values(
            months.map((m) => ({
              projectId: project.id,
              date: lastDayOfMonth(m.month),
              scope: 'project' as const,
              scopeId: project.id,
              actual: m.percent,
              planned: null,
              source: 'manual' as const,
            })),
          );
        }
      });
      return reply.status(204).send(null);
    },
  );
}
