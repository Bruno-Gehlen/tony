import pg from 'pg';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';

export const DEFAULT_TEST_DATABASE_URL = 'postgres://tony:tony@localhost:5432/tony_test';

export default async function setup(): Promise<void> {
  const url = new URL(process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  const admin = new pg.Client({ connectionString: url.toString().replace(url.pathname, '/postgres') });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [dbName]);
    if (!rowCount) await admin.query(`create database "${dbName.replace(/"/g, '""')}"`);
  } finally {
    await admin.end();
  }
  const { db, pool } = createDb(url.toString());
  try {
    await runMigrations(db);
  } finally {
    await pool.end();
  }
}
