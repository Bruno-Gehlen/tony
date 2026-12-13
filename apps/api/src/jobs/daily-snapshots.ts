import type { IsoDate } from '@tony/shared';
import { ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { projects } from '../db/schema.js';
import { upsertTodaySnapshots } from '../services/snapshots.js';

/** Grava o snapshot do dia de todo projeto não entregue. Repetir não duplica (upsert). */
export async function runDailySnapshots(db: Db, today: IsoDate): Promise<number> {
  const rows = await db.select({ id: projects.id }).from(projects).where(ne(projects.status, 'delivered'));
  for (const { id } of rows) {
    await db.transaction((tx) => upsertTodaySnapshots(tx, id, today));
  }
  return rows.length;
}
