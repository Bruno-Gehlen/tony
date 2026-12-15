import { summarizeProject, type IsoDate } from '@tony/shared';
import { and, desc, eq, lte, min, sql } from 'drizzle-orm';
import { progressSnapshots } from '../db/schema.js';
import { loadProjectCalc, type DbOrTx } from './project-data.js';

/** Grava (ou regrava) o snapshot do dia: projeto, cada zona e cada item, com origem 'auto'. */
export async function upsertTodaySnapshots(tx: DbOrTx, projectId: string, today: IsoDate): Promise<void> {
  const { input } = await loadProjectCalc(tx, projectId, today);
  const s = summarizeProject(input);
  const row = (scope: 'project' | 'zone' | 'item', scopeId: string, actual: number | null, planned: number | null) => ({
    projectId,
    date: today,
    scope,
    scopeId,
    actual,
    planned,
    source: 'auto' as const,
  });
  const values = [
    row('project', projectId, s.percent, s.plannedPercent),
    ...s.zones.map((z) => row('zone', z.id, z.percent, z.plannedPercent)),
    ...s.items.map((i) => row('item', i.id, i.percent, i.plannedPercent)),
  ];
  await tx
    .insert(progressSnapshots)
    .values(values)
    .onConflictDoUpdate({
      target: [progressSnapshots.projectId, progressSnapshots.date, progressSnapshots.scope, progressSnapshots.scopeId],
      set: { actual: sql`excluded.actual`, planned: sql`excluded.planned`, source: sql`excluded.source` },
    });
}

/** Para cada escopo, o snapshot mais recente com data <= `date` (qualquer origem). Chave = scopeId. */
export async function snapshotsAt(
  db: DbOrTx,
  projectId: string,
  date: IsoDate,
): Promise<Map<string, { actual: number | null; planned: number | null }>> {
  const rows = await db
    .selectDistinctOn([progressSnapshots.scopeId], {
      scopeId: progressSnapshots.scopeId,
      actual: progressSnapshots.actual,
      planned: progressSnapshots.planned,
    })
    .from(progressSnapshots)
    .where(and(eq(progressSnapshots.projectId, projectId), lte(progressSnapshots.date, date)))
    .orderBy(progressSnapshots.scopeId, desc(progressSnapshots.date));
  return new Map(rows.map((r) => [r.scopeId, { actual: r.actual, planned: r.planned }]));
}

/** Data do snapshot mais antigo do projeto (qualquer escopo e origem), ou null. */
export async function firstSnapshotDate(db: DbOrTx, projectId: string): Promise<IsoDate | null> {
  const [row] = await db
    .select({ d: min(progressSnapshots.date) })
    .from(progressSnapshots)
    .where(eq(progressSnapshots.projectId, projectId));
  return row?.d ?? null;
}
