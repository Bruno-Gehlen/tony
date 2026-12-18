import { DEMO_PROJECT } from '@tony/shared';
import { eq, sql } from 'drizzle-orm';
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

const DEMO_ORGS = [
  { name: 'Fábrica (demonstração)', kind: 'factory' as const },
  { name: 'Cliente Exemplo', kind: 'client' as const },
];

/**
 * Cria o projeto de demonstração (`DEMO_PROJECT.code`) uma vez só. Reaproveita as organizações (por nome) e os
 * usuários (por e-mail) que já existirem — sem alterar nome nem senha — e cria só o que faltar; outros projetos
 * (como o `0427` da demonstração antiga) ficam como estão.
 */
export async function runSeed(db: Db): Promise<{ created: boolean }> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('O seed de demonstração não roda em produção.');
  }
  const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.code, DEMO_PROJECT.code));
  if (existing) return { created: false };

  return db.transaction(async (tx) => {
    const orgIds: string[] = [];
    for (const org of DEMO_ORGS) {
      const [found] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.name, org.name));
      orgIds.push(found?.id ?? (await tx.insert(organizations).values(org).returning({ id: organizations.id }))[0]!.id);
    }
    const [factoryId, clientId] = orgIds as [string, string];
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const userIds: Record<string, string> = {};
    for (const u of DEMO_USERS) {
      const [found] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${u.email.toLowerCase()}`);
      userIds[u.role] =
        found?.id ??
        (
          await tx
            .insert(users)
            .values({ ...u, orgId: u.role === 'client' ? clientId : factoryId, passwordHash })
            .returning({ id: users.id })
        )[0]!.id;
    }
    await seedDemoProject(tx as unknown as Db, {
      accessOrgIds: [clientId],
      leaderIds: [userIds.leader!],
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
