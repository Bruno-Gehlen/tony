import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { organizations, progressSnapshots, projects, users } from '../src/db/schema.js';
import { runDailySnapshots } from '../src/jobs/daily-snapshots.js';
import { upsertTodaySnapshots } from '../src/services/snapshots.js';
import { runSeed } from '../src/seed/cli.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
});
afterEach(async () => {
  await t?.close();
});

const countFor = async (projectId: string) =>
  (await t.db.select().from(progressSnapshots).where(eq(progressSnapshots.projectId, projectId))).length;

describe('snapshot diário', () => {
  it('grava projeto, zonas e itens e pode repetir', async () => {
    expect(await runDailySnapshots(t.db, '2026-12-13')).toBe(2);
    const rows = await t.db.select().from(progressSnapshots).where(eq(progressSnapshots.projectId, w.projectA.id));
    expect(rows.filter((r) => r.scope === 'project')).toHaveLength(1);
    expect(rows.filter((r) => r.scope === 'zone')).toHaveLength(2);
    expect(rows.filter((r) => r.scope === 'item')).toHaveLength(3);
    expect(rows.every((r) => r.source === 'auto' && r.date === '2026-12-13')).toBe(true);
    const before = await countFor(w.projectB.id);

    expect(await runDailySnapshots(t.db, '2026-12-13')).toBe(2);
    expect(await countFor(w.projectA.id)).toBe(6);
    expect(await countFor(w.projectB.id)).toBe(before);
  });

  it('um projeto com falha não impede os demais', async () => {
    const errors: unknown[] = [];
    const n = await runDailySnapshots(t.db, '2026-12-13', {
      snapshot: async (tx, id, today) => {
        if (id === w.projectA.id) throw new Error('falha forçada');
        await upsertTodaySnapshots(tx, id, today);
      },
      log: (_id, err) => errors.push(err),
    });
    expect(n).toBe(1);
    expect(errors).toHaveLength(1);
    expect(await countFor(w.projectA.id)).toBe(0);
    expect(await countFor(w.projectB.id)).toBeGreaterThan(0);
  });

  it('projeto entregue não recebe snapshot', async () => {
    await t.db.update(projects).set({ status: 'delivered' }).where(eq(projects.id, w.projectB.id));
    expect(await runDailySnapshots(t.db, '2026-12-13')).toBe(1);
    expect(await countFor(w.projectB.id)).toBe(0);
    expect(await countFor(w.projectA.id)).toBe(6);
  });
});

describe('histórico manual', () => {
  const put = async (months: { month: string; percent: number }[], projectId = w.projectA.id) =>
    t.app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/baseline`,
      headers: await loginAs(t.app, w.admin),
      payload: { months },
    });

  it('aparece na curva', async () => {
    const res = await put([{ month: '2026-09', percent: 30 }]);
    expect(res.statusCode).toBe(204);
    const [row] = await t.db
      .select()
      .from(progressSnapshots)
      .where(and(eq(progressSnapshots.projectId, w.projectA.id), eq(progressSnapshots.source, 'manual')));
    expect(row).toMatchObject({ date: '2026-09-30', scope: 'project', actual: 30, planned: null });

    const curve = await t.app.inject({
      method: 'GET',
      url: `/api/projects/${w.projectA.id}/curve`,
      headers: await loginAs(t.app, w.admin),
    });
    const points = curve.json().points as { date: string; actual: number | null }[];
    const p = points.find((x) => x.date >= '2026-09-30' && x.date < '2026-12-13');
    expect(p?.actual).toBe(30);
  });

  it('substitui os manuais anteriores e aceita lista vazia', async () => {
    await put([{ month: '2026-08', percent: 10 }, { month: '2026-09', percent: 30 }]);
    expect((await put([{ month: '2026-10', percent: 50 }])).statusCode).toBe(204);
    const dates = (await t.db.select().from(progressSnapshots).where(eq(progressSnapshots.source, 'manual'))).map((r) => r.date);
    expect(dates).toEqual(['2026-10-31']);
    expect((await put([])).statusCode).toBe(204);
    expect(await countFor(w.projectA.id)).toBe(0);
  });

  it('mês atual é recusado', async () => {
    const res = await put([{ month: '2026-11', percent: 20 }, { month: '2026-12', percent: 40 }]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields['months.1']).toBe('Só meses anteriores ao atual.');
  });

  it('mês com snapshot automático é recusado', async () => {
    await t.db.insert(progressSnapshots).values({
      projectId: w.projectA.id, date: '2026-10-15', scope: 'project', scopeId: w.projectA.id,
      actual: 20, planned: 25, source: 'auto',
    });
    const res = await put([{ month: '2026-10', percent: 20 }]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields['months.0']).toBe('Já há registro automático em 10/2026.');
  });

  it('GET devolve os meses manuais em ordem, sem os automáticos', async () => {
    const get = async (u: { email: string } = w.admin) =>
      t.app.inject({ method: 'GET', url: `/api/projects/${w.projectA.id}/baseline`, headers: await loginAs(t.app, u) });
    expect((await get()).json()).toEqual({ months: [] });
    await put([{ month: '2026-09', percent: 30 }, { month: '2026-07', percent: 12.5 }]);
    await t.db.insert(progressSnapshots).values({
      projectId: w.projectA.id, date: '2026-10-15', scope: 'project', scopeId: w.projectA.id,
      actual: 40, planned: 45, source: 'auto',
    });
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ months: [{ month: '2026-07', percent: 12.5 }, { month: '2026-09', percent: 30 }] });
    expect((await get(w.leader)).statusCode).toBe(403);
    expect((await get(w.clientUserA)).statusCode).toBe(403);
    expect((await get(w.clientUserB)).statusCode).toBe(404);
  });

  it('só o administrador; cliente sem acesso recebe 404', async () => {
    const send = async (u: { email: string }) =>
      t.app.inject({
        method: 'PUT',
        url: `/api/projects/${w.projectA.id}/baseline`,
        headers: await loginAs(t.app, u),
        payload: { months: [] },
      });
    expect((await send(w.leader)).statusCode).toBe(403);
    expect((await send(w.clientUserA)).statusCode).toBe(403);
    expect((await send(w.clientUserB)).statusCode).toBe(404);
  });
});

describe('seed', () => {
  it('cria o projeto de demonstração uma vez só', async () => {
    await t.db.delete(projects);
    await t.db.delete(users);
    await t.db.delete(organizations);
    expect(await runSeed(t.db)).toEqual({ created: true });
    expect(await runSeed(t.db)).toEqual({ created: false });

    const login = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-requested-with': 'tony' },
      payload: { email: 'cliente@demo.local', password: 'demo-tony-1234' },
    });
    expect(login.statusCode).toBe(200);
    const cookie = (login.headers['set-cookie'] as string).split(';')[0]!;
    const h = { cookie, 'x-requested-with': 'tony' };
    const list = await t.app.inject({ method: 'GET', url: '/api/projects', headers: h });
    const id = (list.json().projects as { id: string }[])[0]!.id;
    const ov = await t.app.inject({ method: 'GET', url: `/api/projects/${id}/overview`, headers: h });
    // UTM Orizon: só a Fabricação andou (metade do peso), a usina fica em torno de 31%.
    expect(ov.json().project.code).toBe('ORIZON');
    expect(Math.round(ov.json().summary.percent)).toBe(31);
  });

  it('recusa rodar em produção', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(runSeed(t.db)).rejects.toThrow(/produção/);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
