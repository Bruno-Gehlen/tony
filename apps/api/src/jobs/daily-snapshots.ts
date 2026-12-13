import type { IsoDate } from '@tony/shared';
import { ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { projects } from '../db/schema.js';
import { upsertTodaySnapshots } from '../services/snapshots.js';

export interface DailySnapshotOptions {
  snapshot?: typeof upsertTodaySnapshots;
  log?: (projectId: string, err: unknown) => void;
}

/**
 * Grava o snapshot do dia de todo projeto não entregue. Repetir não duplica (upsert).
 * Cada projeto roda na sua transação: a falha de um é registrada e não impede os demais.
 * Devolve quantos projetos foram processados com sucesso.
 */
export async function runDailySnapshots(
  db: Db,
  today: IsoDate,
  opts: DailySnapshotOptions = {},
): Promise<number> {
  const snapshot = opts.snapshot ?? upsertTodaySnapshots;
  const log = opts.log ?? ((id, err) => console.error(`[snapshot] projeto ${id} falhou:`, err));
  const rows = await db.select({ id: projects.id }).from(projects).where(ne(projects.status, 'delivered'));
  let done = 0;
  for (const { id } of rows) {
    try {
      await db.transaction((tx) => snapshot(tx, id, today));
      done++;
    } catch (err) {
      log(id, err);
    }
  }
  return done;
}
