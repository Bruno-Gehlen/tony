import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clientPendings, milestones } from '../src/db/schema.js';
import type { RealtimeEvent } from '../src/realtime/bus.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, START_AT, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
});
afterEach(async () => {
  await t?.close();
});

const req = async (who: { email: string }, method: 'GET' | 'PATCH' | 'POST' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const overview = async () => (await req(w.admin, 'GET', `/api/projects/${w.projectA.id}/overview`)).json();
const byName = async (name: string) => {
  const rows = await t.db.select().from(milestones).where(eq(milestones.projectId, w.projectA.id));
  return rows.find((m) => m.name === name)!;
};

describe('marcos', () => {
  it('líder registra data realizada de um marco', async () => {
    const m = await byName('Montagem concluída');
    const res = await req(w.leader, 'PATCH', `/api/milestones/${m.id}`, { actualDate: '2026-12-10' });
    expect(res.statusCode).toBe(200);
    expect(res.json().milestone.actualDate).toBe('2026-12-10');
    const o = await overview();
    expect(o.milestones.find((x: { id: string }) => x.id === m.id).status).toBe('done');
  });

  it('líder não renomeia marco', async () => {
    const m = await byName('Montagem concluída');
    const res = await req(w.leader, 'PATCH', `/api/milestones/${m.id}`, { name: 'Outro nome' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('forbidden');
    expect(res.json().error.message).toBe('Só o administrador altera nome, ordem e data planejada.');
  });

  it('previsão depois do planejado deixa o marco em risco', async () => {
    const m = await byName('Testes e comissionamento');
    const res = await req(w.leader, 'PATCH', `/api/milestones/${m.id}`, { forecastDate: '2027-03-05' });
    expect(res.statusCode).toBe(200);
    const o = await overview();
    expect(o.milestones.find((x: { id: string }) => x.id === m.id).status).toBe('at_risk');
  });

  it('marco vencido sem data realizada fica em risco; vencendo hoje ainda está no prazo', async () => {
    const m = await byName('Testes e comissionamento');
    const status = async () => (await overview()).milestones.find((x: { id: string }) => x.id === m.id).status;
    expect((await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { plannedDate: '2026-12-10', forecastDate: null })).statusCode).toBe(200);
    expect(await status()).toBe('at_risk');
    await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { plannedDate: '2026-12-13' });
    expect(await status()).toBe('on_track');
    // previsão antes do planejado, mas já vencida
    await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { plannedDate: '2027-01-10', forecastDate: '2026-12-12' });
    expect(await status()).toBe('at_risk');
    await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { actualDate: '2026-12-12' });
    expect(await status()).toBe('done');
  });

  it('a entrega prevista acompanha o marco final', async () => {
    const final = await byName('Entrega e operação assistida');
    const res = await req(w.admin, 'PATCH', `/api/milestones/${final.id}`, { forecastDate: '2027-03-25' });
    expect(res.statusCode).toBe(200);
    const o = await overview();
    expect(o.kpis.delivery.forecast).toBe('2027-03-25');
    expect(o.kpis.delivery.deviationDays).toBe(10);
  });

  it('admin cria e apaga marco; a posição padrão vai para o fim', async () => {
    const res = await req(w.admin, 'POST', `/api/projects/${w.projectA.id}/milestones`, { name: 'Pós-entrega', plannedDate: '2027-04-01' });
    expect(res.statusCode).toBe(201);
    expect(res.json().milestone.position).toBe(8);
    const del = await req(w.admin, 'DELETE', `/api/milestones/${res.json().milestone.id}`);
    expect(del.statusCode).toBe(204);
    expect((await overview()).milestones).toHaveLength(8);
  });

  it('líder não cria nem apaga marco; cliente não altera', async () => {
    const m = await byName('Montagem concluída');
    expect((await req(w.leader, 'POST', `/api/projects/${w.projectA.id}/milestones`, { name: 'X', plannedDate: '2027-04-01' })).statusCode).toBe(403);
    expect((await req(w.leader, 'DELETE', `/api/milestones/${m.id}`)).statusCode).toBe(403);
    expect((await req(w.clientUserA, 'PATCH', `/api/milestones/${m.id}`, { note: 'x' })).statusCode).toBe(403);
  });

  it('data impossível e id malformado são recusados', async () => {
    const m = await byName('Montagem concluída');
    expect((await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { plannedDate: '2027-02-30' })).statusCode).toBe(400);
    expect((await req(w.admin, 'PATCH', '/api/milestones/abc', { note: 'x' })).statusCode).toBe(404);
    expect((await req(w.admin, 'PATCH', '/api/milestones/00000000-0000-4000-8000-000000000000', {})).statusCode).toBe(404);
  });

  it('publica milestones no tempo real depois de gravar', async () => {
    const events: RealtimeEvent[] = [];
    t.bus.subscribe(w.projectA.id, (e) => events.push(e));
    const m = await byName('Montagem concluída');
    await req(w.admin, 'PATCH', `/api/milestones/${m.id}`, { note: 'ok' });
    expect(events.map((e) => e.type)).toEqual(['milestones']);
    expect(events[0]!.audience).toBe('all');
  });
});

describe('pendências do cliente', () => {
  const create = (who: { email: string }, dueDate: string) =>
    req(who, 'POST', `/api/projects/${w.projectA.id}/pendings`, { title: 'Liberar acesso', owner: 'Prefeitura', dueDate });

  it('líder cria pendência e ela aparece como "vence em 7 dias"', async () => {
    const before = (await overview()).kpis.pendings;
    // hoje em Brasília: 2026-12-13
    const res = await create(w.leader, '2026-12-20');
    expect(res.statusCode).toBe(201);
    expect(res.json().pending.status).toBe('open');
    const o = await overview();
    const p = o.pendings.find((x: { id: string }) => x.id === res.json().pending.id);
    expect(p.dueSoon).toBe(true);
    expect(o.kpis.pendings.dueIn7Days).toBe(before.dueIn7Days + 1);
    expect(o.kpis.pendings.open).toBe(before.open + 1);
  });

  it('cliente não cria pendência', async () => {
    const res = await create(w.clientUserA, '2026-12-20');
    expect(res.statusCode).toBe(403);
  });

  it('altera e conclui a pendência', async () => {
    const res = await req(w.leader, 'PATCH', `/api/pendings/${w.projectA.pendingId}`, { status: 'done', note: 'Resolvido' });
    expect(res.statusCode).toBe(200);
    expect(res.json().pending).toMatchObject({ status: 'done', note: 'Resolvido' });
    const o = await overview();
    expect(o.pendings.find((x: { id: string }) => x.id === w.projectA.pendingId).status).toBe('done');
  });

  it('concluir grava resolved_at e reabrir apaga', async () => {
    const id = w.projectA.pendingId;
    const url = `/api/pendings/${id}`;
    const row = async () => (await t.db.select().from(clientPendings).where(eq(clientPendings.id, id)))[0]!;
    t.clock.set(START_AT);
    expect((await req(w.leader, 'PATCH', url, { status: 'done' })).statusCode).toBe(200);
    expect((await row()).resolvedAt?.toISOString()).toBe(new Date(START_AT).toISOString());
    t.clock.advance(60 * 60 * 1000);
    await req(w.leader, 'PATCH', url, { status: 'done' });
    expect((await row()).resolvedAt?.toISOString()).toBe(new Date(START_AT).toISOString());
    await req(w.leader, 'PATCH', url, { status: 'open' });
    expect((await row()).resolvedAt).toBeNull();
  });

  it('apaga a pendência e publica pendings; data impossível dá 400', async () => {
    const events: RealtimeEvent[] = [];
    t.bus.subscribe(w.projectA.id, (e) => events.push(e));
    expect((await create(w.leader, '2026-02-31')).statusCode).toBe(400);
    const del = await req(w.leader, 'DELETE', `/api/pendings/${w.projectA.pendingId}`);
    expect(del.statusCode).toBe(204);
    expect(await t.db.select().from(clientPendings).where(eq(clientPendings.id, w.projectA.pendingId))).toHaveLength(0);
    expect(events.map((e) => e.type)).toEqual(['pendings']);
  });

  it('cliente de outra prefeitura recebe 404 ao criar pendência', async () => {
    const res = await create(w.clientUserB, '2026-12-20');
    expect(res.statusCode).toBe(404);
  });

  it('líder de outro projeto recebe 404', async () => {
    const res = await req(w.otherLeader, 'PATCH', `/api/pendings/${w.projectA.pendingId}`, { note: 'x' });
    expect(res.statusCode).toBe(404);
  });
});
