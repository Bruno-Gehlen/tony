import { todayInSaoPaulo } from '@tony/shared';
import { PgBoss } from 'pg-boss';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { runDailySnapshots } from './daily-snapshots.js';

const QUEUE = 'daily-snapshots';

/** Agenda o snapshot diário às 00:05 de Brasília e processa a fila. */
export async function startScheduler(config: Config, db: Db): Promise<{ stop(): Promise<void> }> {
  const boss = new PgBoss(config.databaseUrl);
  boss.on('error', (err) => console.error('[scheduler]', err));
  await boss.start();
  await boss.createQueue(QUEUE);
  await boss.schedule(QUEUE, '5 0 * * *', null, { tz: 'America/Sao_Paulo' });
  await boss.work(QUEUE, async () => {
    const n = await runDailySnapshots(db, todayInSaoPaulo());
    console.log(`[scheduler] snapshot diário: ${n} projeto(s)`);
  });
  return {
    async stop() {
      await boss.stop();
    },
  };
}
