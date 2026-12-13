import pg from 'pg';
import { createLocalBus, type Bus, type RealtimeEvent } from './bus.js';

const CHANNEL = 'tony_events';
const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000];

export interface BusLogger {
  error(msg: string, err?: unknown): void;
}

const consoleLogger: BusLogger = {
  error: (msg, err) => console.error(`[pg-bus] ${msg}`, err instanceof Error ? err.message : (err ?? '')),
};

/**
 * Bus sobre LISTEN/NOTIFY: várias instâncias da API compartilham os eventos pelo Postgres.
 * O publish vai por um pool; um client dedicado escuta e repassa aos inscritos locais.
 * Se a conexão de escuta cair, reconecta com espera crescente e, ao voltar, avisa todos os
 * projetos com inscritos (evento `project`) para que os clientes releiam o que perderam.
 */
export async function createPgBus(
  databaseUrl: string,
  opts: { log?: BusLogger; backoffMs?: number[] } = {},
): Promise<Bus> {
  const log = opts.log ?? consoleLogger;
  const backoff = opts.backoffMs ?? BACKOFF_MS;
  const local = createLocalBus();
  const counts = new Map<string, number>();
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  pool.on('error', (err) => log.error('erro no pool de publicação', err));

  let closed = false;
  let listener: pg.Client | null = null;
  let retryTimer: NodeJS.Timeout | null = null;
  let attempt = 0;

  const connect = async (): Promise<void> => {
    const client = new pg.Client({ connectionString: databaseUrl });
    let lost = false;
    const onLost = (err?: unknown) => {
      if (lost) return;
      lost = true;
      if (listener === client) listener = null;
      client.removeAllListeners();
      client.on('error', () => {});
      client.end().catch(() => {});
      if (closed) return;
      log.error('conexão de escuta perdida; reconectando', err);
      scheduleRetry();
    };
    client.on('error', onLost);
    client.on('end', () => onLost());
    client.on('notification', (msg) => {
      if (msg.channel !== CHANNEL || !msg.payload) return;
      try {
        const { projectId, event } = JSON.parse(msg.payload) as { projectId: string; event: RealtimeEvent };
        void local.publish(projectId, event);
      } catch {
        // payload inválido: ignora
      }
    });
    await client.connect();
    await client.query(`LISTEN ${CHANNEL}`);
    if (closed) {
      lost = true;
      client.removeAllListeners();
      client.on('error', () => {});
      await client.end().catch(() => {});
      return;
    }
    listener = client;
  };

  const scheduleRetry = () => {
    if (closed || retryTimer) return;
    const delay = backoff[Math.min(attempt, backoff.length - 1)]!;
    attempt++;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect().then(
        () => {
          attempt = 0;
          for (const projectId of counts.keys()) {
            void local.publish(projectId, { type: 'project', audience: 'all' });
          }
        },
        (err) => {
          log.error('falha ao reconectar a escuta', err);
          scheduleRetry();
        },
      );
    }, delay);
  };

  await connect();

  return {
    async publish(projectId, event) {
      // Best-effort: a gravação já foi confirmada; falha no aviso não pode virar erro para o usuário.
      try {
        await pool.query('select pg_notify($1, $2)', [CHANNEL, JSON.stringify({ projectId, event })]);
      } catch (err) {
        log.error('falha ao publicar evento', err);
      }
    },
    subscribe(projectId, fn) {
      counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
      const off = local.subscribe(projectId, fn);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        off();
        const n = (counts.get(projectId) ?? 1) - 1;
        if (n <= 0) counts.delete(projectId);
        else counts.set(projectId, n);
      };
    },
    async close() {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      await local.close();
      const l = listener;
      listener = null;
      await l?.end().catch(() => {});
      await pool.end().catch(() => {});
    },
  };
}
