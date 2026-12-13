import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { ensureStageTemplates } from './db/templates.js';
import { createLocalBus } from './realtime/bus.js';
import { createS3Storage } from './storage/s3.js';

const config = loadConfig();
const { db, pool } = createDb(config.databaseUrl);
await runMigrations(db);
await ensureStageTemplates(db);
const app = await buildApp({ config, db, bus: createLocalBus(), storage: createS3Storage(config.s3) });
await app.listen({ port: config.port, host: '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
