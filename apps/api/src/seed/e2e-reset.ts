import pg from 'pg';
import { createDb } from '../db/client.js';
import { runMigrations } from '../db/migrate.js';
import { ensureStageTemplates } from '../db/templates.js';
import { runSeed } from './cli.js';

/**
 * Recria do zero o banco dedicado aos testes ponta a ponta (padrão `tony_e2e`) e o povoa com o seed de
 * demonstração. Os testes alteram dados, então cada execução parte de um banco novo.
 */
const target = new URL(process.env.E2E_DATABASE_URL ?? 'postgres://tony:tony@localhost:5439/tony_e2e');
const dbName = decodeURIComponent(target.pathname.slice(1));
if (!/^[a-z0-9_]+$/.test(dbName) || !dbName.endsWith('_e2e')) {
  throw new Error(`E2E_DATABASE_URL deve apontar para um banco terminado em _e2e (recebido: ${dbName}).`);
}

const admin = new URL(target);
admin.pathname = '/postgres';
const adminPool = new pg.Pool({ connectionString: admin.toString(), max: 1 });
try {
  await adminPool.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await adminPool.query(`CREATE DATABASE "${dbName}"`);
} finally {
  await adminPool.end();
}

const { db, pool } = createDb(target.toString());
try {
  await runMigrations(db);
  await ensureStageTemplates(db);
  await runSeed(db);
  console.log(`[e2e] banco ${dbName} recriado e povoado.`);
} finally {
  await pool.end();
}
