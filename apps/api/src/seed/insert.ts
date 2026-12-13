import { buildDemoStages, type DemoProjectData } from '@tony/shared';
import type { Db } from '../db/client.js';
import {
  checklistTasks,
  clientPendings,
  itemStages,
  items,
  milestones,
  projectAccess,
  projectLeaders,
  projects,
  zones,
} from '../db/schema.js';

export interface InsertedProject {
  projectId: string;
  zoneIds: Record<string, string>;
  itemIds: Record<string, string>;
  stageIds: Record<string, string>;
}

/** Insere projeto, zonas, itens, etapas, tarefas, marcos e pendências de um conjunto de dados. */
export async function insertProjectData(
  db: Db,
  data: DemoProjectData,
  opts: { accessOrgIds: string[]; leaderIds: string[]; createdBy?: string },
): Promise<InsertedProject> {
  const createdBy = opts.createdBy ?? opts.leaderIds[0];
  const hasTasks = data.items.some((i) => i.done?.length || i.todo?.length);
  if (hasTasks && !createdBy) throw new Error('insertProjectData: informe createdBy para criar tarefas.');

  return db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        code: data.code,
        name: data.name,
        city: data.city,
        state: data.state,
        contractDate: data.contractDate,
        contractDelivery: data.contractDelivery,
        status: data.status,
      })
      .returning({ id: projects.id });
    const projectId = project!.id;

    const zoneIds: Record<string, string> = {};
    if (data.zones.length) {
      const rows = await tx
        .insert(zones)
        .values(data.zones.map((z) => ({ projectId, code: z.code, name: z.name, position: z.position })))
        .returning({ id: zones.id, code: zones.code });
      for (const r of rows) zoneIds[r.code] = r.id;
    }

    const itemIds: Record<string, string> = {};
    const stageIds: Record<string, string> = {};
    for (const [index, item] of data.items.entries()) {
      const [row] = await tx
        .insert(items)
        .values({
          projectId,
          zoneId: zoneIds[item.zone]!,
          tag: item.tag,
          name: item.name,
          kind: item.kind,
          weight: item.weight,
          position: index,
        })
        .returning({ id: items.id });
      const itemId = row!.id;
      itemIds[item.tag] = itemId;

      const stages = await tx
        .insert(itemStages)
        .values(
          buildDemoStages(item).map((s) => ({
            itemId,
            position: s.position,
            name: s.name,
            weight: s.weight,
            percent: s.percent,
            plannedStart: s.plannedStart,
            plannedEnd: s.plannedEnd,
            forecastEnd: s.forecastEnd,
            actualStart: s.actualStart,
            actualEnd: s.actualEnd,
            visual: s.visual,
            isField: s.isField,
          })),
        )
        .returning({ id: itemStages.id, position: itemStages.position });
      for (const s of stages) stageIds[`${item.tag}:${s.position}`] = s.id;

      const tasks = [
        ...(item.done ?? []).map((text) => ({ text, done: true })),
        ...(item.todo ?? []).map((text) => ({ text, done: false })),
      ];
      if (tasks.length) {
        await tx.insert(checklistTasks).values(
          tasks.map((t, position) => ({
            itemId,
            text: t.text,
            done: t.done,
            doneAt: t.done ? new Date(`${data.contractDate}T12:00:00Z`) : null,
            doneBy: t.done ? createdBy! : null,
            position,
            createdBy: createdBy!,
          })),
        );
      }
    }

    if (data.milestones.length) {
      await tx.insert(milestones).values(data.milestones.map((m, position) => ({ projectId, ...m, position })));
    }
    if (data.pendings.length) {
      await tx.insert(clientPendings).values(data.pendings.map((p) => ({ projectId, ...p })));
    }
    if (opts.accessOrgIds.length) {
      await tx.insert(projectAccess).values(opts.accessOrgIds.map((orgId) => ({ projectId, orgId })));
    }
    if (opts.leaderIds.length) {
      await tx.insert(projectLeaders).values(opts.leaderIds.map((userId) => ({ projectId, userId })));
    }
    return { projectId, zoneIds, itemIds, stageIds };
  });
}
