import { summarizeProject, type IsoDate, type ItemKind, type ItemSummary, type ProjectCalcInput, type StageCalc } from '@tony/shared';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { itemStages, items, milestones, projects, zones } from '../db/schema.js';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export interface ProjectCalcRows {
  project: typeof projects.$inferSelect;
  zones: (typeof zones.$inferSelect)[];
  items: (typeof items.$inferSelect)[];
  stages: (typeof itemStages.$inferSelect)[];
  milestones: (typeof milestones.$inferSelect)[];
}

/** Única ponte entre o banco e `summarizeProject`. */
export async function loadProjectCalc(
  db: DbOrTx,
  projectId: string,
  today: IsoDate,
): Promise<{ input: ProjectCalcInput; rows: ProjectCalcRows }> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) throw new Error(`loadProjectCalc: projeto ${projectId} não existe`);
  const zoneRows = await db.select().from(zones).where(eq(zones.projectId, projectId)).orderBy(asc(zones.position));
  const itemRows = await db.select().from(items).where(eq(items.projectId, projectId)).orderBy(asc(items.position));
  const stageRows = itemRows.length
    ? await db
        .select()
        .from(itemStages)
        .where(inArray(itemStages.itemId, itemRows.map((i) => i.id)))
        .orderBy(asc(itemStages.position))
    : [];
  const milestoneRows = await db
    .select()
    .from(milestones)
    .where(eq(milestones.projectId, projectId))
    .orderBy(desc(milestones.position));

  const final = milestoneRows[0];
  const input: ProjectCalcInput = {
    items: itemRows.map((it) => ({
      id: it.id,
      zoneId: it.zoneId,
      kind: it.kind as ItemKind,
      weight: it.weight,
      stages: stageRows.filter((s) => s.itemId === it.id).map(toStageCalc),
    })),
    zones: zoneRows.map((z) => ({ id: z.id })),
    finalMilestoneDate: final ? (final.actualDate ?? final.forecastDate ?? final.plannedDate) : null,
    contractDelivery: project.contractDelivery,
    today,
  };
  return {
    input,
    rows: { project, zones: zoneRows, items: itemRows, stages: stageRows, milestones: milestoneRows },
  };
}

function toStageCalc(s: typeof itemStages.$inferSelect): StageCalc {
  return {
    name: s.name,
    weight: s.weight,
    percent: s.percent,
    plannedStart: s.plannedStart,
    plannedEnd: s.plannedEnd,
    forecastEnd: s.forecastEnd,
    actualStart: s.actualStart,
    actualEnd: s.actualEnd,
    visual: s.visual as StageCalc['visual'],
    isField: s.isField,
  };
}

/** Resumo calculado de um item (pelo cálculo do projeto inteiro). */
export async function itemSummaryOf(db: DbOrTx, projectId: string, itemId: string, today: IsoDate): Promise<ItemSummary> {
  const { input } = await loadProjectCalc(db, projectId, today);
  const summary = summarizeProject(input).items.find((i) => i.id === itemId);
  if (!summary) throw new Error(`itemSummaryOf: item ${itemId} fora do projeto ${projectId}`);
  return summary;
}
