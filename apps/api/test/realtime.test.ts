import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb } from '../src/db/client.js';
import { createPgBus } from '../src/realtime/pg-bus.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, testConfig, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let base: string;
const cleanups: (() => Promise<void>)[] = [];

beforeEach(async () => {
  t = await createTestContext({ bus: 'pg' });
  w = await seedWorld(t.db);
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(t.app.server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  for (const fn of cleanups.splice(0)) await fn();
  await t?.close();
});

interface SseEvent {
  event: string;
  data: any;
}

/** Abre o stream e devolve os primeiros `untilEvents` eventos (ou o que chegou até o timeout). */
async function readSse(
  url: string,
  headers: Record<string, string>,
  untilEvents: number,
  timeoutMs = 3000,
): Promise<SseEvent[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const out: SseEvent[] = [];
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (res.status !== 200) throw new Error(`status ${res.status}`);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (out.length < untilEvents) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (ev) out.push({ event: ev, data: data ? JSON.parse(data) : null });
      }
    }
  } catch (e) {
    if (!ctrl.signal.aborted) throw e;
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
  return out.slice(0, untilEvents);
}

/** A leitura começa na hora; os testes esperam um instante antes de provocar a mudança. */
const openStream = readSse;

const stagePatch = async (app: typeof t.app, headers: Record<string, string>, percent: number) =>
  app.inject({
    method: 'PATCH',
    url: `/api/stages/${w.projectA.stageIds['CT-01:3']}`,
    headers,
    payload: { percent },
  });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('tempo real', () => {
  it('cliente conectado recebe aviso quando o líder muda um %', async () => {
    const client = await loginAs(t.app, w.clientUserA);
    const leader = await loginAs(t.app, w.leader);
    const p = openStream(`${base}/api/projects/${w.projectA.id}/stream`, client, 2);
    await wait(300);
    const res = await stagePatch(t.app, leader, 75);
    expect(res.statusCode).toBe(200);
    const events = await p;
    expect(events[0]).toEqual({ event: 'ready', data: {} });
    expect(events[1]).toEqual({ event: 'change', data: { type: 'item', itemId: w.projectA.itemIds['CT-01'] } });
  });

  it('nota interna avisa o líder mas não o cliente', async () => {
    const client = await loginAs(t.app, w.clientUserA);
    const leader = await loginAs(t.app, w.leader);
    const url = `${base}/api/projects/${w.projectA.id}/stream`;
    const forLeader = openStream(url, leader, 2);
    const forClient = openStream(url, client, 2, 1000);
    await wait(300);
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/items/${w.projectA.itemIds['CT-01']}/notes`,
      headers: leader,
      payload: { text: 'Falta parafuso', visibility: 'internal' },
    });
    expect(res.statusCode).toBe(201);
    const l = await forLeader;
    expect(l.map((e) => e.event)).toEqual(['ready', 'change']);
    const c = await forClient;
    expect(c.map((e) => e.event)).toEqual(['ready']);
  });

  it('stream de projeto alheio → 404', async () => {
    const other = await loginAs(t.app, w.clientUserB);
    const res = await fetch(`${base}/api/projects/${w.projectA.id}/stream`, { headers: other });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('not_found');
  });

  it('quem enxerga o projeto abre o stream (positivo)', async () => {
    const client = await loginAs(t.app, w.clientUserA);
    const events = await readSse(`${base}/api/projects/${w.projectA.id}/stream`, client, 1);
    expect(events).toEqual([{ event: 'ready', data: {} }]);
  });

  it('duas instâncias da API compartilham eventos pelo Postgres', async () => {
    const { db: db2, pool: pool2 } = createDb(testConfig.databaseUrl);
    const bus2 = await createPgBus(testConfig.databaseUrl);
    const app2 = await buildApp({ config: testConfig, db: db2, bus: bus2 });
    await app2.listen({ port: 0, host: '127.0.0.1' });
    cleanups.push(async () => {
      await app2.close();
      await bus2.close();
      await pool2.end();
    });
    const base2 = `http://127.0.0.1:${(app2.server.address() as AddressInfo).port}`;
    const client = await loginAs(t.app, w.clientUserA);
    const leader = await loginAs(t.app, w.leader);
    const p = openStream(`${base2}/api/projects/${w.projectA.id}/stream`, client, 2);
    await wait(300);
    const res = await stagePatch(t.app, leader, 80);
    expect(res.statusCode).toBe(200);
    const events = await p;
    expect(events.map((e) => e.event)).toEqual(['ready', 'change']);
    expect(events[1]!.data).toEqual({ type: 'item', itemId: w.projectA.itemIds['CT-01'] });
  });

  it('reconecta a escuta depois que o Postgres derruba a conexão e avisa os projetos', async () => {
    const bus = await createPgBus(testConfig.databaseUrl, { backoffMs: [100], log: { error: () => {} } });
    cleanups.push(() => bus.close());
    const got: string[] = [];
    bus.subscribe(w.projectA.id, (e) => got.push(e.type));
    const { rows } = await t.db.execute<{ pid: number }>(
      sql`select pid from pg_stat_activity where query like 'LISTEN tony_events%' and pid <> pg_backend_pid()`,
    );
    // derruba todos os listeners (inclui o do bus do contexto); só o do bus novo precisa voltar
    for (const r of rows) await t.db.execute(sql`select pg_terminate_backend(${r.pid})`);
    await wait(800);
    expect(got).toContain('project');
    await bus.publish(w.projectA.id, { type: 'item', itemId: 'x', audience: 'all' });
    await wait(300);
    expect(got).toContain('item');
  });

  it('falha ao publicar no tempo real não derruba a gravação já confirmada', async () => {
    const failing: typeof t.bus = { ...t.bus, publish: async () => { throw new Error('boom'); } };
    (t.app.deps as { bus: typeof t.bus }).bus = failing;
    const leader = await loginAs(t.app, w.leader);
    const res = await stagePatch(t.app, leader, 70);
    expect(res.statusCode).toBe(200);
  });
});
