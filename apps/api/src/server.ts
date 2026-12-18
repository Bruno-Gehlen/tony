import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { ensureStageTemplates } from './db/templates.js';
import { startScheduler } from './jobs/scheduler.js';
import { createSmtpMailer } from './mail/mailer.js';
import { createPgBus } from './realtime/pg-bus.js';
import { randomBytes } from 'node:crypto';
import { createPgStorage } from './storage/postgres.js';
import { createS3Storage } from './storage/s3.js';

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl);
await runMigrations(db);
await ensureStageTemplates(db);
const bus = await createPgBus(config.databaseUrl);
const app = await buildApp({
  config,
  db,
  bus,
  storage:
    config.storage === 's3'
      ? createS3Storage(config.s3)
      : createPgStorage(db, { secret: config.filesSecret ?? randomBytes(32) }),
  mailer: createSmtpMailer(config.smtpUrl, config.mailFrom),
});
const scheduler = await startScheduler(config, db);

// Sinais registrados antes do listen: um SIGTERM durante a subida também encerra com limpeza.
let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, async () => {
    if (stopping) return;
    stopping = true;
    let failed = false;
    try {
      await scheduler.stop();
      await app.close();
      await bus.close();
      await pool.end();
    } catch (err) {
      failed = true;
      console.error('[server] falha ao encerrar', err);
    } finally {
      process.exit(failed ? 1 : 0);
    }
  });
}

await app.listen({ host: '0.0.0.0', port: config.port });
