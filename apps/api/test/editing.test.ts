import { todayInSaoPaulo, summarizeProject } from '@tony/shared';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeEvents, checklistTasks, feedEntries, itemStages, progressSnapshots } from '../src/db/schema.js';
import type { RealtimeEvent } from '../src/realtime/bus.js';
import { loadProjectCalc } from '../src/services/project-data.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let stageId: string;
let published: RealtimeEvent[];

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
  stageId = w.projectA.stageIds['CT-01:3']!;
  published = [];
  t.bus.subscribe(w.projectA.id, (e) => published.push(e));
});
afterEach(async () => {
  await t?.close();
});

const MIN = 60_000;

const req = async (who: { email: string }, method: 'GET' | 'PATCH' | 'POST' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const patchStage = (body: Record<string, unknown>, who: { email: string } = w.leader, id = stageId) =>
  req(who, 'PATCH', `/api/stages/${id}`, body);

const feed = () => t.db.select().from(feedEntries).where(eq(feedEntries.projectId, w.projectA.id));

const ctTask = async (text: string) => {
  const [row] = await t.db
    .select()
    .from(checklistTasks)
    .where(and(eq(checklistTasks.itemId, w.projectA.itemIds['CT-01']!), eq(checklistTasks.text, text)));
  return row!;
};

describe('mudanças na hora', () => {
  it('líder altera % e recebe o item recalculado', async () => {
    const res = await patchStage({ percent: 75 });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.stage.percent).toBe(75);
    expect(body.item.id).toBe(w.projectA.itemIds['CT-01']);
    expect(body.item.percent).toBe(80);
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ field: 'percent', before: 60, after: 75 });
    expect(typeof body.events[0].id).toBe('number');
    const [ev] = await t.db.select().from(changeEvents);
    expect(ev).toMatchObject({ entity: 'stage', entityId: stageId, field: 'percent', before: 60, after: 75 });
    expect(ev!.meta).toEqual({ stageName: 'Montagem em campo', stagePosition: 3 });
  });

  it('publica item e feed no tempo real depois de gravar', async () => {
    await patchStage({ percent: 75 });
    expect(published).toEqual(
      expect.arrayContaining([
        { type: 'item', itemId: w.projectA.itemIds['CT-01'], audience: 'all' },
        { type: 'feed', audience: 'all' },
      ]),
    );
  });

  it('reenviar o mesmo valor não cria evento nem feed', async () => {
    await patchStage({ percent: 75 });
    published = [];
    const res = await patchStage({ percent: 75 });
    expect(res.statusCode).toBe(200);
    expect(res.json().events).toEqual([]);
    expect(await t.db.select().from(changeEvents)).toHaveLength(1);
    expect(await feed()).toHaveLength(1);
    expect(published).toEqual([]);
  });

  it('duas mudanças em 10 min viram uma entrada', async () => {
    await patchStage({ percent: 75 });
    t.clock.advance(10 * MIN);
    await patchStage({ percent: 80 });
    const rows = await feed();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.summary).toBe('Montagem em campo 60% → 80%');
    expect(rows[0]!.eventIds).toHaveLength(2);
    expect(rows[0]!.endedAt.toISOString()).toBe(t.clock.now.toISOString());
  });

  it('depois de 31 min abre outra entrada', async () => {
    await patchStage({ percent: 75 });
    t.clock.advance(31 * MIN);
    await patchStage({ percent: 80 });
    const rows = await feed();
    expect(rows.map((r) => r.summary).sort()).toEqual(['Montagem em campo 60% → 75%', 'Montagem em campo 75% → 80%']);
  });

  it('ir e voltar ao mesmo valor apaga a entrada', async () => {
    await patchStage({ percent: 75 });
    await patchStage({ percent: 60 });
    expect(await feed()).toHaveLength(0);
    expect(await t.db.select().from(changeEvents)).toHaveLength(2);
  });

  it('previsão vira evento e entra no feed', async () => {
    const res = await patchStage({ forecastEnd: '2027-01-30' });
    expect(res.json().events[0]).toMatchObject({ field: 'forecastEnd', before: '2027-01-18', after: '2027-01-30' });
    expect(res.json().stage.forecastEnd).toBe('2027-01-30');
    expect((await feed())[0]!.summary).toBe('previsão Montagem em campo: 18/01 → 30/01');
  });

  it('100% grava fim real no dia de Brasília', async () => {
    t.clock.set('2026-12-14T01:30:00Z');
    const res = await patchStage({ percent: 100 });
    expect(res.json().stage.actualEnd).toBe('2026-12-13');
    const snaps = await t.db.select().from(progressSnapshots).where(eq(progressSnapshots.projectId, w.projectA.id));
    expect(snaps.length).toBeGreaterThan(0);
    expect(new Set(snaps.map((s) => s.date))).toEqual(new Set(['2026-12-13']));
  });

  it('voltar de 100 limpa o fim real', async () => {
    await patchStage({ percent: 100 });
    const res = await patchStage({ percent: 90 });
    expect(res.json().stage.actualEnd).toBeNull();
    expect(res.json().stage.actualStart).not.toBeNull();
  });

  it('0% limpa o início real e o primeiro % > 0 grava hoje', async () => {
    const testes = w.projectA.stageIds['CT-01:4']!;
    const first = await patchStage({ percent: 10 }, w.leader, testes);
    expect(first.json().stage.actualStart).toBe('2026-12-13');
    const zero = await patchStage({ percent: 0 }, w.leader, testes);
    expect(zero.json().stage.actualStart).toBeNull();
  });

  it('snapshot do dia é atualizado a cada mudança', async () => {
    const today = todayInSaoPaulo(t.clock.now);
    const check = async () => {
      const { input } = await loadProjectCalc(t.db, w.projectA.id, today);
      const summary = summarizeProject(input);
      const [snap] = await t.db
        .select()
        .from(progressSnapshots)
        .where(
          and(
            eq(progressSnapshots.projectId, w.projectA.id),
            eq(progressSnapshots.date, '2026-12-13'),
            eq(progressSnapshots.scope, 'project'),
          ),
        );
      expect(snap!.actual).toBe(summary.percent);
      expect(snap!.planned).toBe(summary.plannedPercent);
      expect(snap!.source).toBe('auto');
      return snap!.actual;
    };
    await patchStage({ percent: 75 });
    const a = await check();
    await patchStage({ percent: 90 });
    const b = await check();
    expect(b).toBeGreaterThan(a!);
    const [itemSnap] = await t.db
      .select()
      .from(progressSnapshots)
      .where(and(eq(progressSnapshots.scope, 'item'), eq(progressSnapshots.scopeId, w.projectA.itemIds['CT-01']!)));
    expect(itemSnap!.actual).toBe(86);
    const zoneSnaps = await t.db.select().from(progressSnapshots).where(eq(progressSnapshots.scope, 'zone'));
    expect(zoneSnaps).toHaveLength(2);
  });

  it('duas mudanças simultâneas no mesmo projeto: o snapshot do dia reflete as duas', async () => {
    const headers = await loginAs(t.app, w.leader);
    const patch = (id: string, percent: number) =>
      t.app.inject({ method: 'PATCH', url: `/api/stages/${id}`, headers, payload: { percent } });
    for (let round = 0; round < 5; round++) {
      const [a, b] = await Promise.all([
        patch(w.projectA.stageIds['CT-01:3']!, 61 + round),
        patch(w.projectA.stageIds['EC-01:3']!, 31 + round),
      ]);
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      const { input } = await loadProjectCalc(t.db, w.projectA.id, '2026-12-13');
      const summary = summarizeProject(input);
      const snaps = await t.db
        .select()
        .from(progressSnapshots)
        .where(and(eq(progressSnapshots.projectId, w.projectA.id), eq(progressSnapshots.date, '2026-12-13')));
      expect(snaps.find((s) => s.scope === 'project')!.actual).toBe(summary.percent);
      for (const z of summary.zones) expect(snaps.find((s) => s.scopeId === z.id)!.actual).toBe(z.percent);
      for (const i of summary.items) expect(snaps.find((s) => s.scopeId === i.id)!.actual).toBe(i.percent);
    }
  });

  it('nota interna não entra no feed; nota de cliente entra', async () => {
    const itemId = w.projectA.itemIds['CT-01']!;
    const internal = await req(w.leader, 'POST', `/api/items/${itemId}/notes`, { text: 'Falta parafuso', visibility: 'internal' });
    expect(internal.statusCode).toBe(201);
    expect(internal.json().note).toMatchObject({ text: 'Falta parafuso', visibility: 'internal' });
    expect(await feed()).toHaveLength(0);
    expect(published).toEqual([{ type: 'item', itemId, audience: 'internal' }]);

    const client = await req(w.leader, 'POST', `/api/items/${itemId}/notes`, { text: 'Cabine fechada amanhã', visibility: 'client' });
    expect(client.statusCode).toBe(201);
    const rows = await feed();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.clientNote).toBe('Cabine fechada amanhã');
    expect(rows[0]!.summary).toBe('');
  });

  it('tarefa concluída entra no feed', async () => {
    const task = await ctTask('Escada de acesso');
    const res = await req(w.leader, 'PATCH', `/api/tasks/${task.id}`, { done: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().task).toMatchObject({ id: task.id, done: true });
    expect(res.json().events).toHaveLength(1);
    const [row] = await t.db.select().from(checklistTasks).where(eq(checklistTasks.id, task.id));
    expect(row!.doneBy).toBe(w.leader.id);
    expect(row!.doneAt).not.toBeNull();
    expect((await feed())[0]!.summary).toContain('concluído: Escada de acesso');
  });

  it('criar e excluir tarefa registram eventos', async () => {
    const itemId = w.projectA.itemIds['CT-01']!;
    const created = await req(w.leader, 'POST', `/api/items/${itemId}/tasks`, { text: 'Pintura final' });
    expect(created.statusCode).toBe(201);
    expect(created.json().task).toMatchObject({ text: 'Pintura final', done: false });
    expect((await feed())[0]!.summary).toBe('nova tarefa: Pintura final');

    const del = await req(w.leader, 'DELETE', `/api/tasks/${created.json().task.id}`);
    expect(del.statusCode).toBe(200);
    expect(del.json().events).toHaveLength(1);
    expect(await t.db.select().from(checklistTasks).where(eq(checklistTasks.id, created.json().task.id))).toHaveLength(0);
    expect(await feed()).toHaveLength(0);
  });

  it('cliente não edita (403) e líder de outro projeto não vê (404)', async () => {
    expect((await patchStage({ percent: 75 }, w.clientUserA)).statusCode).toBe(403);
    expect((await patchStage({ percent: 75 }, w.otherLeader)).statusCode).toBe(404);
    expect((await patchStage({ percent: 75 }, w.clientUserB)).statusCode).toBe(404);
    const task = await ctTask('Escada de acesso');
    expect((await req(w.clientUserA, 'PATCH', `/api/tasks/${task.id}`, { done: true })).statusCode).toBe(403);
    expect((await req(w.otherLeader, 'DELETE', `/api/tasks/${task.id}`)).statusCode).toBe(404);
    expect((await patchStage({ percent: 75 }, w.leader, '00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
    const [st] = await t.db.select().from(itemStages).where(eq(itemStages.id, stageId));
    expect(st!.percent).toBe(60);
  });

  it('percent 101 → 400', async () => {
    const res = await patchStage({ percent: 101 });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid');
  });
});
