import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { organizations, projectAccess, projectLeaders, projects, users } from '../src/db/schema.js';
import { DEMO_USERS, runSeed } from '../src/seed/cli.js';
import { hashPassword } from '../src/auth/passwords.js';
import { seedDemoProject } from '../src/seed/demo.js';
import { createTestContext, type TestContext } from './helpers.js';

let t: TestContext;

beforeEach(async () => {
  t = await createTestContext();
  await t.db.delete(projects);
  await t.db.delete(users);
  await t.db.delete(organizations);
});
afterEach(async () => {
  await t?.close();
});

describe('runSeed', () => {
  it('banco vazio: cria a Orizon uma vez só', async () => {
    expect(await runSeed(t.db)).toEqual({ created: true });
    expect(await runSeed(t.db)).toEqual({ created: false });
    expect((await t.db.select().from(projects)).map((p) => p.code)).toEqual(['ORIZON']);
  });

  it('banco com a demonstração antiga: reaproveita organizações e usuários e cria a Orizon', async () => {
    const [factory, client] = await t.db
      .insert(organizations)
      .values([
        { name: 'Fábrica (demonstração)', kind: 'factory' },
        { name: 'Cliente Exemplo', kind: 'client' },
      ])
      .returning();
    const passwordHash = await hashPassword('senha-trocada');
    const old = await t.db
      .insert(users)
      .values(
        DEMO_USERS.map((u) => ({
          ...u,
          name: `${u.name} (editado)`,
          orgId: u.role === 'client' ? client!.id : factory!.id,
          passwordHash,
        })),
      )
      .returning();
    const oldLeader = old.find((u) => u.role === 'leader')!;
    await seedDemoProject(t.db, { accessOrgIds: [client!.id], leaderIds: [oldLeader.id] }, FIXTURE_PROJECT);

    expect(await runSeed(t.db)).toEqual({ created: true });

    expect(await t.db.select().from(organizations)).toHaveLength(2);
    const after = await t.db.select().from(users);
    expect(after).toHaveLength(3);
    expect(after.every((u) => u.passwordHash === passwordHash && u.name.endsWith('(editado)'))).toBe(true);
    const codes = (await t.db.select().from(projects)).map((p) => p.code).sort();
    expect(codes).toEqual(['0427', 'ORIZON']);
    const [orizon] = await t.db.select().from(projects).where(eq(projects.code, 'ORIZON'));
    const access = await t.db.select().from(projectAccess).where(eq(projectAccess.projectId, orizon!.id));
    expect(access.map((a) => a.orgId)).toEqual([client!.id]);
    const leaders = await t.db.select().from(projectLeaders).where(eq(projectLeaders.projectId, orizon!.id));
    expect(leaders.map((l) => l.userId)).toEqual([oldLeader.id]);
  });

  it('estado parcial: organizações e dois usuários existem, falta o cliente — cria o cliente na organização existente', async () => {
    const [factory, client] = await t.db
      .insert(organizations)
      .values([
        { name: 'Fábrica (demonstração)', kind: 'factory' },
        { name: 'Cliente Exemplo', kind: 'client' },
      ])
      .returning();
    const passwordHash = await hashPassword('x');
    await t.db
      .insert(users)
      .values(DEMO_USERS.filter((u) => u.role !== 'client').map((u) => ({ ...u, orgId: factory!.id, passwordHash })));

    expect(await runSeed(t.db)).toEqual({ created: true });

    expect(await t.db.select().from(organizations)).toHaveLength(2);
    const [created] = await t.db.select().from(users).where(eq(users.email, 'cliente@demo.local'));
    expect(created!.orgId).toBe(client!.id);
    const [orizon] = await t.db.select().from(projects).where(eq(projects.code, 'ORIZON'));
    const access = await t.db.select().from(projectAccess).where(eq(projectAccess.projectId, orizon!.id));
    expect(access.map((a) => a.orgId)).toEqual([client!.id]);
  });

  it('organização do cliente renomeada: o acesso vai para a organização do usuário cliente, sem criar outra', async () => {
    const [factory, client] = await t.db
      .insert(organizations)
      .values([
        { name: 'Fábrica (demonstração)', kind: 'factory' },
        { name: 'Prefeitura de Teste', kind: 'client' },
      ])
      .returning();
    const passwordHash = await hashPassword('x');
    await t.db
      .insert(users)
      .values(DEMO_USERS.map((u) => ({ ...u, orgId: u.role === 'client' ? client!.id : factory!.id, passwordHash })));

    expect(await runSeed(t.db)).toEqual({ created: true });

    expect(await t.db.select().from(organizations)).toHaveLength(2);
    const [orizon] = await t.db.select().from(projects).where(eq(projects.code, 'ORIZON'));
    const access = await t.db.select().from(projectAccess).where(eq(projectAccess.projectId, orizon!.id));
    expect(access.map((a) => a.orgId)).toEqual([client!.id]);
  });
});
