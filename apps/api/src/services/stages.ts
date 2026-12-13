import { todayInSaoPaulo, type IsoDate, type SessionUser } from '@tony/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { itemStages, items } from '../db/schema.js';
import { httpError } from '../errors.js';
import type { Tx } from './project-data.js';
import { recordChanges, transact, type ChangeEventRow, type ChangeInput } from './changes.js';

export type StageRow = typeof itemStages.$inferSelect;

export interface StagePatchInput {
  percent?: number;
  forecastEnd?: IsoDate | null;
}

/** Datas realizadas são consequência do %: recalculadas aqui (também no desfazer e no restaurar). */
export function actualDatesFor(
  percent: number,
  current: { actualStart: IsoDate | null; actualEnd: IsoDate | null },
  today: IsoDate,
): { actualStart: IsoDate | null; actualEnd: IsoDate | null } {
  let { actualStart, actualEnd } = current;
  if (percent === 0) actualStart = null;
  else if (actualStart === null) actualStart = today;
  if (percent < 100) actualEnd = null;
  else if (actualEnd === null) actualEnd = today;
  return { actualStart, actualEnd };
}

export function updateStage(
  app: FastifyInstance,
  user: SessionUser,
  stageId: string,
  patch: StagePatchInput,
  opts: { revertsEventId?: number } = {},
): Promise<{ events: ChangeEventRow[]; stage: StageRow; projectId: string }> {
  return transact(app, (tx) => applyStagePatch(tx, app, user, stageId, patch, opts));
}

/** Versão que roda numa transação já aberta (usada também pelo desfazer e pelo restaurar). */
export async function applyStagePatch(
  tx: Tx,
  app: FastifyInstance,
  user: SessionUser,
  stageId: string,
  patch: StagePatchInput,
  opts: { revertsEventId?: number } = {},
): Promise<{ events: ChangeEventRow[]; stage: StageRow; projectId: string }> {
  {
    const [found] = await tx
      .select({ stage: itemStages, projectId: items.projectId })
      .from(itemStages)
      .innerJoin(items, eq(items.id, itemStages.itemId))
      .where(eq(itemStages.id, stageId))
      .for('update', { of: itemStages });
    if (!found) throw httpError(404, 'not_found', 'Não encontrado.');
    const { stage, projectId } = found;

    const set: Partial<StageRow> = {};
    if (patch.percent !== undefined) {
      set.percent = patch.percent;
      Object.assign(set, actualDatesFor(patch.percent, stage, todayInSaoPaulo(app.deps.clock())));
    }
    if (patch.forecastEnd !== undefined) set.forecastEnd = patch.forecastEnd;

    const [updated] = Object.keys(set).length
      ? await tx.update(itemStages).set(set).where(eq(itemStages.id, stageId)).returning()
      : [stage];

    const meta = { stageName: stage.name, stagePosition: stage.position };
    const changes: ChangeInput[] = [];
    if (patch.percent !== undefined) {
      changes.push({ itemId: stage.itemId, entity: 'stage', entityId: stageId, field: 'percent', before: stage.percent, after: patch.percent, meta });
    }
    if (patch.forecastEnd !== undefined) {
      changes.push({ itemId: stage.itemId, entity: 'stage', entityId: stageId, field: 'forecastEnd', before: stage.forecastEnd, after: patch.forecastEnd, meta });
    }
    const events = await recordChanges(tx, app, user, projectId, changes, opts);
    return { events, stage: updated!, projectId };
  }
}
