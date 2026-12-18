import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { demoItemCalc, summarizeProject } from '@tony/shared';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { curvePoints, MAX_CURVE_POINTS } from '../src/services/curve.js';
import { eq } from 'drizzle-orm';
import { progressSnapshots, projects } from '../src/db/schema.js';
import { seedDemoProject } from '../src/seed/demo.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let demo: Awaited<ReturnType<typeof seedDemoProject>>;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
  await t.db.update(projects).set({ code: 'A-0427' }).where(eq(projects.id, w.projectA.id));
  demo = await seedDemoProject(t.db, { accessOrgIds: [w.clientA.id], leaderIds: [w.leader.id] }, FIXTURE_PROJECT);
});
afterEach(async () => {
  await t?.close();
});

type Point = { date: string; planned: number | null; actual: number | null };

const curve = async () => {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/projects/${demo.projectId}/curve`,
    headers: await loginAs(t.app, w.clientUserA),
  });
  expect(res.statusCode).toBe(200);
  return res.json() as { points: Point[]; today: string; contractDelivery: string | null };
};

describe('curva', () => {
  it('previsão muito distante não gera milhares de pontos', () => {
    const input = {
      items: FIXTURE_PROJECT.items.map(demoItemCalc),
      zones: FIXTURE_PROJECT.zones.map((z) => ({ id: z.code })),
      finalMilestoneDate: '2100-12-31',
      contractDelivery: '2027-03-15',
      today: '2026-12-13',
    };
    const summary = summarizeProject(input);
    expect(summary.forecastDelivery).toBe('2100-12-31');
    const points = curvePoints(input, summary, [], '2026-06-02');
    expect(points.length).toBeLessThanOrEqual(MAX_CURVE_POINTS + 1);
    expect(points.map((p) => p.date)).toContain('2026-12-13');
    expect(points[0]!.date).toBe('2026-07-23');
  });

  it('previsão de etapa fora de 2000–2100 é recusada com mensagem', async () => {
    const res = await t.app.inject({
      method: 'PATCH',
      url: `/api/stages/${demo.stageIds['CT-01:4']}`,
      headers: await loginAs(t.app, w.leader),
      payload: { forecastEnd: '3026-01-01' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields.forecastEnd).toBe('Use uma data entre 2000 e 2100.');
    expect((await curve()).points.length).toBeLessThan(100);
  });

  it('grade semanal do primeiro início planejado até a entrega prevista, com hoje a mais', async () => {
    const body = await curve();
    expect(body.today).toBe('2026-12-13');
    expect(body.contractDelivery).toBe('2027-03-15');
    const dates = body.points.map((p) => p.date);
    expect(dates[0]).toBe('2026-07-23'); // início do Projeto do galpão
    expect(dates).toContain('2026-12-13');
    expect(dates).toEqual([...dates].sort());
    const last = dates.at(-1)!;
    expect(last >= '2027-03-12' && last <= '2027-03-19').toBe(true);
    expect(body.points[0]!.planned).toBe(0);
    expect(body.points.at(-1)!.planned).toBe(100);
  });

  it('curva: hoje usa o % atual e o passado vem dos snapshots', async () => {
    await t.db.insert(progressSnapshots).values({
      projectId: demo.projectId,
      date: '2026-11-29',
      scope: 'project',
      scopeId: demo.projectId,
      actual: 55,
      planned: 60,
      source: 'manual',
    });
    const { points } = await curve();
    const before = points.filter((p) => p.date < '2026-12-13');
    const lastBefore = before.at(-1)!;
    expect(lastBefore.date >= '2026-12-06' && lastBefore.date <= '2026-12-12').toBe(true);
    expect(lastBefore.actual).toBe(55);
    expect(points.filter((p) => p.date < '2026-11-29').every((p) => p.actual === null)).toBe(true);
    const today = points.find((p) => p.date === '2026-12-13')!;
    expect(today.actual).toBeCloseTo(63.4, 1);
    expect(points.filter((p) => p.date > '2026-12-13').every((p) => p.actual === null)).toBe(true);
  });
});
