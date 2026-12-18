import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { createDb, type Db } from '../src/db/client.js';
import { ensureStageTemplates } from '../src/db/templates.js';
import { createMemoryMailer } from '../src/mail/mailer.js';
import { createLocalBus, type Bus } from '../src/realtime/bus.js';
import { createMemoryStorage } from '../src/storage/memory.js';
import { createPgStorage } from '../src/storage/postgres.js';
import type { Storage } from '../src/storage/storage.js';
import { createPgBus } from '../src/realtime/pg-bus.js';
import type { PdfRenderer } from '../src/report/pdf.js';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://tony:tony@localhost:5439/tony_test';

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
  mail: ReturnType<typeof createMemoryMailer>;
  storage: Storage;
  close(): Promise<void>;
}

export const testConfig: Config = {
  databaseUrl: TEST_DATABASE_URL,
  webOrigin: 'http://localhost:5173',
  port: 0,
  cookieSecure: false,
  storage: 'postgres',
  s3: {
    endpoint: 'http://localhost:9000',
    publicEndpoint: 'http://localhost:9000',
    region: 'us-east-1',
    bucket: 'tony-test',
    accessKey: 'tony',
    secretKey: 'tony-minio-secret',
    forcePathStyle: true,
  },
  smtpUrl: 'smtp://localhost:1025',
  mailFrom: 'Tony <nao-responda@tony.local>',
  nodeEnv: 'test',
  trustProxy: false,
};

/** Renderer de PDF falso: não abre navegador. */
export const fakePdfRenderer = (): PdfRenderer => ({
  render: async () => Buffer.from('%PDF-fake'),
  close: async () => {},
});

export async function createTestContext(
  opts: { bus?: 'local' | 'pg'; pdf?: PdfRenderer; storage?: 'memory' | 'postgres' } = {},
): Promise<TestContext> {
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
  const bus = opts.bus === 'pg' ? await createPgBus(TEST_DATABASE_URL) : createLocalBus();
  const mail = createMemoryMailer();
  const storage =
    opts.storage === 'postgres' ? createPgStorage(db, { secret: 'segredo-de-teste' }) : createMemoryStorage();
  const app = await buildApp({
    config: testConfig,
    db,
    clock: () => clock.now,
    bus,
    mailer: mail,
    storage,
    pdf: opts.pdf ?? fakePdfRenderer(),
  });
  await app.ready();

  return {
    app,
    db,
    clock,
    bus,
    mail,
    storage,
    async close() {
      await app.close();
      await bus.close();
      await pool.end();
    },
  };
}

export const SENHA_TESTE = 'senha-de-teste-123';

/** Faz login pelo endpoint real e devolve os cabeçalhos para as próximas chamadas. */
export async function loginAs(
  app: FastifyInstance,
  user: { email: string },
): Promise<Record<string, string>> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { 'x-requested-with': 'tony' },
    payload: { email: user.email, password: SENHA_TESTE },
  });
  if (res.statusCode !== 200) {
    throw new Error(`loginAs falhou para ${user.email}: ${res.statusCode} ${res.body}`);
  }
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  const cookie = first?.split(';')[0];
  if (!cookie) throw new Error('loginAs: resposta sem cookie');
  return { cookie, 'x-requested-with': 'tony' };
}
