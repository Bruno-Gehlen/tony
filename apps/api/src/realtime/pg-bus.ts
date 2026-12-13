import pg from 'pg';
import { createLocalBus, type Bus, type RealtimeEvent } from './bus.js';

const CHANNEL = 'tony_events';

/**
 * Bus sobre LISTEN/NOTIFY: várias instâncias da API compartilham os eventos pelo Postgres.
 * O publish vai por um pool; um client dedicado escuta e repassa aos inscritos locais.
 */
export async function createPgBus(databaseUrl: string): Promise<Bus> {
  const local = createLocalBus();
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  pool.on('error', () => {});
  const listener = new pg.Client({ connectionString: databaseUrl });
  listener.on('error', () => {});
  listener.on('notification', (msg) => {
    if (msg.channel !== CHANNEL || !msg.payload) return;
    try {
      const { projectId, event } = JSON.parse(msg.payload) as { projectId: string; event: RealtimeEvent };
      void local.publish(projectId, event);
    } catch {
      // payload inválido: ignora
    }
  });
  await listener.connect();
  await listener.query(`LISTEN ${CHANNEL}`);

  return {
    async publish(projectId, event) {
      await pool.query('select pg_notify($1, $2)', [CHANNEL, JSON.stringify({ projectId, event })]);
    },
    subscribe: local.subscribe,
    async close() {
      await local.close();
      await listener.end().catch(() => {});
      await pool.end().catch(() => {});
    },
  };
}
