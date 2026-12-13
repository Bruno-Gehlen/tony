import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { sql } from 'drizzle-orm';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { registerErrorHandling } from './errors.js';
import { createLocalBus, type Bus } from './realtime/bus.js';

// `mailer` e `storage` entram nas Tarefas 4 e 11.
export interface AppDeps {
  config: Config;
  db: Db;
  clock?: () => Date;
  bus?: Bus;
}

export interface ResolvedDeps extends AppDeps {
  clock: () => Date;
  bus: Bus;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: ResolvedDeps;
  }
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.config.nodeEnv === 'test' ? false : true });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  app.decorate('deps', {
    ...deps,
    clock: deps.clock ?? (() => new Date()),
    bus: deps.bus ?? createLocalBus(),
  });

  app.get('/api/health', async () => {
    await deps.db.execute(sql`select 1`);
    return { ok: true, db: true };
  });

  return app;
}
