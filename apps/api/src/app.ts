import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import { authPlugin } from './auth/plugin.js';
import { authRoutes } from './auth/routes.js';
import { adminRoutes } from './routes/admin.js';
import { structureRoutes } from './routes/structure.js';
import { milestoneRoutes } from './routes/milestones.js';
import { pendingRoutes } from './routes/pendings.js';
import { editingRoutes } from './routes/editing.js';
import { historyRoutes } from './routes/history.js';
import { fileRoutes } from './routes/files.js';
import { readingRoutes } from './routes/reading.js';
import { spreadsheetRoutes } from './routes/spreadsheet.js';
import { reportRoutes } from './routes/report.js';
import { baselineRoutes } from './routes/baseline.js';
import { streamRoutes } from './realtime/stream.js';
import { storedFileRoutes } from './routes/stored-files.js';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { httpError, registerErrorHandling } from './errors.js';
import { createMemoryMailer, type Mailer } from './mail/mailer.js';
import { createLocalBus, type Bus } from './realtime/bus.js';
import { createChromiumRenderer, type PdfRenderer } from './report/pdf.js';
import { createMemoryStorage } from './storage/memory.js';
import { isPgStorage } from './storage/postgres.js';
import type { Storage } from './storage/storage.js';

export interface AppDeps {
  config: Config;
  db: Db;
  clock?: () => Date;
  bus?: Bus;
  mailer?: Mailer;
  storage?: Storage;
  pdf?: PdfRenderer;
}

export interface ResolvedDeps extends AppDeps {
  clock: () => Date;
  bus: Bus;
  mailer: Mailer;
  storage: Storage;
  pdf: PdfRenderer;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: ResolvedDeps;
  }
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.config.nodeEnv === 'test' ? false : true,
    forceCloseConnections: true,
    trustProxy: deps.config.trustProxy,
  });
  // JSON vazio vira "sem corpo": front que sempre manda Content-Type em DELETE/undo não recebe erro.
  const jsonParser = app.getDefaultJsonParser('error', 'error');
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, raw, done) => {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (text.trim() === '') return done(null, undefined);
    jsonParser(req, text, done);
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  app.decorate('deps', {
    ...deps,
    clock: deps.clock ?? (() => new Date()),
    bus: deps.bus ?? createLocalBus(),
    mailer: deps.mailer ?? createMemoryMailer(),
    storage: deps.storage ?? createMemoryStorage(),
    pdf: deps.pdf ?? createChromiumRenderer({ executablePath: deps.config.chromiumPath }),
  });
  // O Chromium (se chegou a abrir) fecha junto com a API.
  app.addHook('onClose', async () => {
    await app.deps.pdf.close();
  });

  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () =>
      httpError(429, 'rate_limited', 'Muitas tentativas. Tente de novo em alguns minutos.'),
  });
  await app.register(authPlugin);
  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(structureRoutes);
  await app.register(milestoneRoutes);
  await app.register(pendingRoutes);
  await app.register(editingRoutes);
  await app.register(historyRoutes);
  await app.register(readingRoutes);
  await app.register(fileRoutes);
  await app.register(spreadsheetRoutes);
  await app.register(reportRoutes);
  await app.register(baselineRoutes);
  await app.register(streamRoutes);
  if (isPgStorage(app.deps.storage)) await app.register(storedFileRoutes, { storage: app.deps.storage });

  app.get('/api/health', async () => {
    await deps.db.execute(sql`select 1`);
    return { ok: true, db: true };
  });

  return app;
}
