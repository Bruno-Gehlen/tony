import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { progressSnapshots } from '../src/db/schema.js';
import { defaultPeriod, parsePeriod, periodFileTag, reportMonths } from '../src/report/period.js';
import { snapshotsAt } from '../src/services/snapshots.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

describe('períodos do relatório', () => {
  it('reportMonths: do contrato (ou do 1º snapshot) até o mês atual, mais recente primeiro', () => {
    expect(reportMonths('2026-08-20', null, '2026-12-14')).toEqual(['2026-12', '2026-11', '2026-10', '2026-09', '2026-08']);
    expect(reportMonths('2026-08-20', '2026-10-02', '2026-12-14')[2]).toBe('2026-10');
    expect(reportMonths('2026-08-20', '2026-10-02', '2026-12-14')).toHaveLength(3);
  });

  it('reportMonths nunca volta vazio: início depois do mês atual vira [mês atual]', () => {
    expect(reportMonths('2027-02-01', null, '2026-12-14')).toEqual(['2026-12']);
    expect(reportMonths('2026-08-20', '2027-01-05', '2026-12-14')).toEqual(['2026-12']);
  });

  it('defaultPeriod: último mês fechado; senão o atual', () => {
    expect(defaultPeriod(['2026-12', '2026-11', '2026-10'], '2026-12-14')).toBe('2026-11');
    expect(defaultPeriod(['2026-12'], '2026-12-14')).toBe('2026-12');
  });

  it('parsePeriod', () => {
    const m = parsePeriod('2026-11', '2026-12-14', '2026-08');
    expect(m).toMatchObject({ kind: 'month', month: '2026-11', start: '2026-11-01', end: '2026-11-30', closed: true, label: 'novembro de 2026' });
    expect(parsePeriod('2026-12', '2026-12-14', '2026-08')).toMatchObject({ end: '2026-12-14', closed: false, label: 'dezembro de 2026' });
    const i = parsePeriod('inicio', '2026-12-14', '2026-08');
    expect(i).toMatchObject({ kind: 'inicio', start: null, end: '2026-12-14', closed: false, label: 'desde o início até 14/12/2026' });
    expect(periodFileTag(m)).toBe('2026-11');
    expect(periodFileTag(i)).toBe('inicio-ate-2026-12-14');
    for (const bad of ['2026-07', '2027-01', '2026-13', 'abc']) {
      expect(() => parsePeriod(bad, '2026-12-14', '2026-08'), bad).toThrowError(
        expect.objectContaining({ status: 400, code: 'invalid_period', message: 'Período inválido.' }),
      );
    }
  });
});

describe('snapshotsAt e rota', () => {
  let t: TestContext;
  let w: World;
  beforeEach(async () => {
    t = await createTestContext();
    w = await seedWorld(t.db);
  });
  afterEach(async () => {
    await t?.close();
  });

  it('snapshotsAt pega a linha mais recente até a data (manual vale)', async () => {
    const itemId = w.projectA.itemIds['CT-01']!;
    const row = (date: string, actual: number, source: 'auto' | 'manual') => ({
      projectId: w.projectA.id, date, scope: 'item' as const, scopeId: itemId, actual, planned: 50, source,
    });
    await t.db.insert(progressSnapshots).values([row('2026-11-10', 40, 'auto'), row('2026-11-28', 55, 'manual')]);
    expect((await snapshotsAt(t.db, w.projectA.id, '2026-11-30')).get(itemId)).toEqual({ actual: 55, planned: 50 });
    expect((await snapshotsAt(t.db, w.projectA.id, '2026-11-15')).get(itemId)?.actual).toBe(40);
    expect((await snapshotsAt(t.db, w.projectA.id, '2026-11-05')).has(itemId)).toBe(false);
  });

  it('GET report/periods: cliente com acesso 200; de outro projeto 404', async () => {
    const ok = await t.app.inject({ method: 'GET', url: `/api/projects/${w.projectA.id}/report/periods`, headers: await loginAs(t.app, w.clientUserA) });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.months.length).toBeGreaterThan(0);
    expect(body.months).toContain(body.default);
    const no = await t.app.inject({ method: 'GET', url: `/api/projects/${w.projectB.id}/report/periods`, headers: await loginAs(t.app, w.clientUserA) });
    expect(no.statusCode).toBe(404);
  });
});
