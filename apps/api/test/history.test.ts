import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeEvents, checklistTasks, feedEntries, itemNotes, itemStages } from '../src/db/schema.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let stageId: string;
let itemId: string;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
  stageId = w.projectA.stageIds['CT-01:3']!;
  itemId = w.projectA.itemIds['CT-01']!;
});
afterEach(async () => {
  await t?.close();
});

const req = async (who: { email: string }, method: 'GET' | 'PATCH' | 'POST', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const patchStage = (body: Record<string, unknown>, who: { email: string } = w.leader) =>
  req(who, 'PATCH', `/api/stages/${stageId}`, body);
const stage = async () => (await t.db.select().from(itemStages).where(eq(itemStages.id, stageId)))[0]!;
const feed = () => t.db.select().from(feedEntries).where(eq(feedEntries.projectId, w.projectA.id));
const undo = (id: number, who: { email: string } = w.leader) => req(who, 'POST', `/api/events/${id}/undo`);

describe('desfazer', () => {
  it('desfazer em 10 s volta o valor e o feed', async () => {
    const first = await patchStage({ percent: 75 });
    const evId = first.json().events[0].id;
    t.clock.advance(10_000);
    const res = await undo(evId);
    expect(res.statusCode).toBe(200);
    expect(res.json().events[0]).toMatchObject({ field: 'percent', before: 75, after: 60 });
    expect((await stage()).percent).toBe(60);
    expect(await feed()).toHaveLength(0);
    const evs = await t.db.select().from(changeEvents);
    expect(evs).toHaveLength(2);
    expect(evs[1]!.revertsEventId).toBe(evId);
  });

  it('desfazer depois de 61 s → 409 undo_expired', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    t.clock.advance(61_000);
    const res = await undo(evId);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'undo_expired', message: 'O prazo para desfazer passou. Use o histórico.' });
    expect((await stage()).percent).toBe(75);
  });

  it('desfazer depois que outro líder mudou → 409 com o nome dele', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    t.clock.advance(5_000);
    await patchStage({ percent: 90 }, w.admin);
    const res = await undo(evId);
    expect(res.statusCode).toBe(409);
    const err = res.json().error;
    expect(err.code).toBe('conflict');
    expect(err.message).toContain('Ana Admin');
    expect(err.message).toMatch(/às \d{2}:\d{2}\. Use o histórico para restaurar\.$/);
    expect(err.message).toContain('às 12:00'); // 15:00Z + 5 s = 12:00 em Brasília
    expect((await stage()).percent).toBe(90);
    const hist = await req(w.admin, 'GET', `/api/items/${itemId}/history`);
    expect(hist.json().history).toHaveLength(2);
  });

  it('desfazer duas vezes → 409 already_undone', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    expect((await undo(evId)).statusCode).toBe(200);
    const res = await undo(evId);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('already_undone');
  });

  it('outro usuário não desfaz', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    const res = await undo(evId, w.admin);
    expect(res.statusCode).toBe(403);
    expect((await stage()).percent).toBe(75);
  });

  it('desfazer tarefa criada a apaga', async () => {
    const created = await req(w.leader, 'POST', `/api/items/${itemId}/tasks`, { text: 'Tarefa do desfazer' });
    const evId = created.json().events[0].id;
    const res = await undo(evId);
    expect(res.statusCode).toBe(200);
    expect(await t.db.select().from(checklistTasks).where(eq(checklistTasks.text, 'Tarefa do desfazer'))).toHaveLength(0);
    expect(await feed()).toHaveLength(0);
  });

  it('desfazer tarefa criada que outro já marcou → 409 com o nome dele', async () => {
    const created = await req(w.leader, 'POST', `/api/items/${itemId}/tasks`, { text: 'Tarefa marcada' });
    const { task, events } = created.json();
    t.clock.advance(5_000);
    await req(w.admin, 'PATCH', `/api/tasks/${task.id}`, { done: true });
    const res = await undo(events[0].id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('conflict');
    expect(res.json().error.message).toContain('Ana Admin');
    expect(await t.db.select().from(checklistTasks).where(eq(checklistTasks.id, task.id))).toHaveLength(1);
  });

  it('desfazer nota criada a apaga e tira do feed', async () => {
    const created = await req(w.leader, 'POST', `/api/items/${itemId}/notes`, { text: 'Chegou o guindaste', visibility: 'client' });
    expect(await feed()).toHaveLength(1);
    const res = await undo(created.json().events[0].id);
    expect(res.statusCode).toBe(200);
    expect(await t.db.select().from(itemNotes)).toHaveLength(0);
    expect(await feed()).toHaveLength(0);
  });

  it('desfazer a conclusão de tarefa reabre', async () => {
    const created = await req(w.leader, 'POST', `/api/items/${itemId}/tasks`, { text: 'Pintar' });
    const taskId = created.json().task.id;
    const done = await req(w.leader, 'PATCH', `/api/tasks/${taskId}`, { done: true });
    expect((await undo(done.json().events[0].id)).statusCode).toBe(200);
    const [row] = await t.db.select().from(checklistTasks).where(eq(checklistTasks.id, taskId));
    expect(row!.done).toBe(false);
  });

  it('desfazer 100% → 60% limpa a data realizada', async () => {
    const evId = (await patchStage({ percent: 100 })).json().events[0].id;
    expect((await stage()).actualEnd).not.toBeNull();
    await undo(evId);
    const s = await stage();
    expect(s.percent).toBe(60);
    expect(s.actualEnd).toBeNull();
  });
});

describe('restaurar', () => {
  it('restaurar põe o valor antigo, sem prazo', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    await patchStage({ percent: 90 }, w.admin);
    t.clock.advance(2 * 24 * 3600_000);
    const res = await req(w.leader, 'POST', `/api/events/${evId}/restore`);
    expect(res.statusCode).toBe(200);
    expect(res.json().events[0]).toMatchObject({ field: 'percent', before: 90, after: 60 });
    expect((await stage()).percent).toBe(60);
  });

  it('cliente não restaura nem vê o histórico', async () => {
    const evId = (await patchStage({ percent: 75 })).json().events[0].id;
    expect((await req(w.clientUserA, 'POST', `/api/events/${evId}/restore`)).statusCode).toBe(403);
    expect((await req(w.clientUserB, 'POST', `/api/events/${evId}/restore`)).statusCode).toBe(404);
  });
});

describe('histórico', () => {
  it('histórico lista quem, quando, antes e depois', async () => {
    await patchStage({ percent: 75 });
    t.clock.advance(1000);
    await patchStage({ forecastEnd: '2026-12-30' }, w.admin);
    const res = await req(w.leader, 'GET', `/api/items/${itemId}/history`);
    expect(res.statusCode).toBe(200);
    const { history } = res.json();
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ user: { name: 'Ana Admin' }, label: 'Montagem em campo · previsão', after: '2026-12-30', revertsEventId: null });
    expect(history[1]).toMatchObject({
      user: { name: 'Lia Líder' },
      entity: 'stage',
      field: 'percent',
      label: 'Montagem em campo · %',
      before: 60,
      after: 75,
    });
    expect(history[1].at).toBe('2026-12-13T15:00:00.000Z');
  });

  it('cliente não vê o histórico', async () => {
    await patchStage({ percent: 75 });
    expect((await req(w.clientUserA, 'GET', `/api/items/${itemId}/history`)).statusCode).toBe(403);
    expect((await req(w.clientUserB, 'GET', `/api/items/${itemId}/history`)).statusCode).toBe(404);
  });
});
