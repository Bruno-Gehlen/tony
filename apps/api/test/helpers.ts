import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { createDb, type Db } from '../src/db/client.js';
import { ensureStageTemplates } from '../src/db/templates.js';
import { createLocalBus, type Bus } from '../src/realtime/bus.js';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://tony:tony@localhost:5432/tony_test';

export const START_AT = '2026-12-13T15:00:00Z';

export interface TestClock {
  now: Date;
  set(iso: string): void;
  advance(ms: number): void;
}

export interface TestContext {
  app: FastifyInstance;
  db: Db;
  clock: TestClock;
  bus: Bus;
  close(): Promise<void>;
}

export const testConfig: Config = {
  databaseUrl: TEST_DATABASE_URL,
  webOrigin: 'http://localhost:5173',
  port: 0,
  cookieSecure: false,
  s3: {
    endpoint: 'http://localhost:9000',
    region: 'us-east-1',
    bucket: 'tony-test',
    accessKey: 'tony',
    secretKey: 'tony-minio-secret',
    forcePathStyle: true,
  },
  smtpUrl: 'smtp://localhost:1025',
  mailFrom: 'Tony <nao-responda@tony.local>',
  nodeEnv: 'test',
};

export async function createTestContext(): Promise<TestContext> {
  const { db, pool } = createDb(TEST_DATABASE_URL);
  const { rows } = await db.execute<{ t: string }>(
    sql`select quote_ident(tablename) as t from pg_tables where schemaname = 'public' and tablename <> '__drizzle_migrations'`,
  );
  if (rows.length) {
    await db.execute(sql.raw(`truncate table ${rows.map((r) => r.t).join(', ')} restart identity cascade`));
  }
  await ensureStageTemplates(db);

  const clock: TestClock = {
    now: new Date(START_AT),
    set(iso) {
      clock.now = new Date(iso);
    },
    advance(ms) {
      clock.now = new Date(clock.now.getTime() + ms);
    },
  };
  const bus = createLocalBus();
  const app = await buildApp({ config: testConfig, db, clock: () => clock.now, bus });
  await app.ready();

  return {
    app,
    db,
    clock,
    bus,
    async close() {
      await app.close();
      await bus.close();
      await pool.end();
    },
  };
}
