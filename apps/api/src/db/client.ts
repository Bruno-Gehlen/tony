import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

export function createDb(url: string): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url });
  // Sem ouvinte, um erro de conexão ociosa (Postgres reiniciado, failover) derruba o processo.
  pool.on('error', (err) => console.error('[db] erro em conexão ociosa:', err.message));
  const db = drizzle(pool, { schema });
  return { db, pool };
}
