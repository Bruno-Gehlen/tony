import { DEMO_PROJECT } from '@tony/shared';
import { eq } from 'drizzle-orm';
import { hashPassword } from '../auth/passwords.js';
import { loadConfig } from '../config.js';
import { createDb, type Db } from '../db/client.js';
import { runMigrations } from '../db/migrate.js';
import { organizations, projects, users } from '../db/schema.js';
import { ensureStageTemplates } from '../db/templates.js';
import { seedDemoProject } from './demo.js';

export const DEMO_PASSWORD = 'demo-tony-1234';
export const DEMO_USERS = [
  {
    name: 'Administrador Demo',
    email: 'admin@demo.local',
    role: 'admin' as const,
  },
  { name: 'Líder Demo', email: 'lider@demo.local', role: 'leader' as const },
  {
    name: 'Cliente Demo',
    email: 'cliente@demo.local',
    role: 'client' as const,
  },
];

/** Cria organizações, usuários e a usina de demonstração (projeto `DEMO_PROJECT.code`), uma vez só. */
export async function runSeed(db: Db): Promise<{ created: boolean }> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('O seed de demonstração não roda em produção.');
  }
  const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.code, DEMO_PROJECT.code));
  if (existing) return { created: false };

  return db.transaction(async (tx) => {
    const [factory, client] = await tx
      .insert(organizations)
      .values([
        { name: 'Fábrica (demonstração)', kind: 'factory' },
        { name: 'Cliente Exemplo', kind: 'client' },
      ])
      .returning();
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const rows = await tx
      .insert(users)
      .values(
        DEMO_USERS.map((u) => ({
          ...u,
          orgId: u.role === 'client' ? client!.id : factory!.id,
          passwordHash,
        })),
      )
      .returning({ id: users.id, role: users.role });
    const leader = rows.find((u) => u.role === 'leader')!;
    await seedDemoProject(tx as unknown as Db, {
      accessOrgIds: [client!.id],
      leaderIds: [leader.id],
    });
    return { created: true };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.NODE_ENV === 'production') {
    console.error('O seed de demonstração não roda em produção.');
    process.exit(1);
  }
  const config = loadConfig();
  const { db, pool } = createDb(config.databaseUrl);
  try {
    await runMigrations(db);
    await ensureStageTemplates(db);
    const { created } = await runSeed(db);
    console.log(created ? 'Projeto de demonstração criado.' : 'Projeto de demonstração já existia.');
    console.log(`Senha de todos os usuários: ${DEMO_PASSWORD}`);
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(6)} ${u.email}`);
  } finally {
    await pool.end();
  }
}
