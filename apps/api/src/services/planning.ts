import type { PlanningItem, PlanningPut } from '@tony/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { itemStages, items, projects, zones } from '../db/schema.js';
import { httpError } from '../errors.js';

export async function readPlanning(app: FastifyInstance, projectId: string): Promise<PlanningItem[]> {
  const { db } = app.deps;
  const rows = await db
    .select({
      itemId: items.id,
      tag: items.tag,
      name: items.name,
      zoneCode: zones.code,
      weight: items.weight,
    })
    .from(items)
    .innerJoin(zones, eq(zones.id, items.zoneId))
    .where(eq(items.projectId, projectId))
    .orderBy(asc(zones.position), asc(items.position), asc(items.tag));
  if (!rows.length) return [];
  const stageRows = await db
    .select()
    .from(itemStages)
    .where(inArray(itemStages.itemId, rows.map((r) => r.itemId)))
    .orderBy(asc(itemStages.position));
  return rows.map((r) => ({
    ...r,
    stages: stageRows
      .filter((s) => s.itemId === r.itemId)
      .map((s) => ({
        stageId: s.id,
        name: s.name,
        position: s.position,
        weight: s.weight,
        plannedStart: s.plannedStart,
        plannedEnd: s.plannedEnd,
      })),
  }));
}

/** Valida tudo antes de gravar; grava numa única transação. */
export async function applyPlanning(app: FastifyInstance, projectId: string, body: PlanningPut): Promise<void> {
  const { db } = app.deps;
  const current = await readPlanning(app, projectId);
  const byId = new Map(current.map((i) => [i.itemId, i]));
  const fields: Record<string, string> = {};
  const seen = new Set<string>();

  body.items.forEach((it, i) => {
    const cur = byId.get(it.itemId);
    if (!cur) {
      fields[`items.${i}.itemId`] = 'Item não pertence a este projeto.';
      return;
    }
    if (seen.has(it.itemId)) {
      fields[`items.${i}.itemId`] = `Item ${cur.tag} repetido.`;
      return;
    }
    seen.add(it.itemId);
    const own = new Map(cur.stages.map((s) => [s.stageId, s]));
    const given = new Set<string>();
    let stagesOk = true;
    it.stages.forEach((s, j) => {
      if (!own.has(s.stageId) || given.has(s.stageId)) {
        fields[`items.${i}.stages.${j}`] = `Etapa não pertence a ${cur.tag}.`;
        stagesOk = false;
        return;
      }
      given.add(s.stageId);
      if (s.plannedStart && s.plannedEnd && s.plannedStart > s.plannedEnd) {
        fields[`items.${i}.stages.${j}`] = `Início depois do fim em ${cur.tag} · ${own.get(s.stageId)!.name}.`;
      }
    });
    if (!stagesOk) return;
    const total = cur.stages.reduce(
      (sum, s) => sum + (it.stages.find((x) => x.stageId === s.stageId)?.weight ?? s.weight),
      0,
    );
    if (total !== 100) {
      fields[`items.${i}.stages`] = `Os pesos das etapas de ${cur.tag} somam ${total}; precisam somar 100.`;
    }
  });

  if (Object.keys(fields).length) throw httpError(400, 'invalid', 'Dados inválidos.', fields);

  await db.transaction(async (tx) => {
    if (body.contractDelivery) {
      await tx.update(projects).set({ contractDelivery: body.contractDelivery }).where(eq(projects.id, projectId));
    }
    for (const it of body.items) {
      if (it.weight !== undefined) {
        await tx.update(items).set({ weight: it.weight }).where(and(eq(items.id, it.itemId), eq(items.projectId, projectId)));
      }
      for (const s of it.stages) {
        await tx
          .update(itemStages)
          .set({ weight: s.weight, plannedStart: s.plannedStart, plannedEnd: s.plannedEnd })
          .where(and(eq(itemStages.id, s.stageId), eq(itemStages.itemId, it.itemId)));
      }
    }
  });
}
