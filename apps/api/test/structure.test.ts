import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { itemStages } from '../src/db/schema.js';
import type { RealtimeEvent } from '../src/realtime/bus.js';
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

const req = async (who: { email: string }, method: 'GET' | 'PATCH' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const zonesOf = async () => {
  const res = await req(w.admin, 'GET', `/api/projects/${w.projectA.id}`);
  return res.json().zones as { id: string; code: string }[];
};
const newItem = async (over: Record<string, unknown> = {}) => {
  const [z] = await zonesOf();
  return req(w.admin, 'POST', `/api/projects/${w.projectA.id}/items`, {
    zoneId: z!.id,
    tag: 'XX-01',
    name: 'Novo',
    kind: 'equipment',
    ...over,
  });
};
const planning = async (who: { email: string } = w.admin) =>
  (await req(who, 'GET', `/api/projects/${w.projectA.id}/planning`)).json();

const okBody = (p: { items: { itemId: string; stages: { stageId: string; weight: number; plannedStart: string | null; plannedEnd: string | null }[] }[] }) => ({
  items: p.items.map((i) => ({
    itemId: i.itemId,
    stages: i.stages.map((s) => ({ stageId: s.stageId, weight: s.weight, plannedStart: s.plannedStart, plannedEnd: s.plannedEnd })),
  })),
});

describe('estrutura e planejamento', () => {
  it('item novo de equipamento nasce com as 4 etapas do modelo', async () => {
    const res = await newItem();
    expect(res.statusCode).toBe(201);
    const stages = await t.db.select().from(itemStages).where(eq(itemStages.itemId, res.json().item.id));
    stages.sort((a, b) => a.position - b.position);
    expect(stages.map((s) => s.name)).toEqual(['Fabricação', 'Transporte e mobilização', 'Montagem e instalação', 'Comissionamento e entrega']);
    expect(stages.map((s) => s.weight)).toEqual([50, 5, 35, 10]);
    expect(stages.map((s) => s.visual)).toEqual(['outline', 'translucent', 'assembling', 'assembled']);
    expect(stages.map((s) => s.isField)).toEqual([false, false, true, true]);
    expect(stages.every((s) => s.percent === 0 && s.plannedStart === null && s.plannedEnd === null)).toBe(true);
  });

  it('item de obra civil usa o modelo civil', async () => {
    const res = await newItem({ tag: 'CV-09', kind: 'civil' });
    const stages = await t.db.select().from(itemStages).where(eq(itemStages.itemId, res.json().item.id));
    stages.sort((a, b) => a.position - b.position);
    expect(stages.map((s) => s.name)).toEqual(['Projeto', 'Fundação', 'Estrutura metálica', 'Cobertura', 'Fechamento e piso']);
  });

  it('lista os modelos de etapa', async () => {
    const res = await req(w.leader, 'GET', '/api/stage-templates');
    expect(res.statusCode).toBe(200);
    expect(res.json().templates.map((x: { key: string }) => x.key).sort()).toEqual(['civil', 'equipment']);
  });

  it('planejamento com pesos que não somam 100 é recusado e nomeia o item', async () => {
    const p = await planning();
    const body = okBody(p);
    const idx = p.items.findIndex((i: { tag: string }) => i.tag === 'CT-01');
    body.items[idx]!.stages[0]!.weight -= 5;
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid');
    expect(res.json().error.fields[`items.${idx}.stages`]).toBe(
      'Os pesos das etapas de CT-01 somam 95; precisam somar 100.',
    );
  });

  it('início depois do fim é recusado', async () => {
    const p = await planning();
    const body = okBody(p);
    const idx = p.items.findIndex((i: { tag: string }) => i.tag === 'CT-01');
    body.items[idx]!.stages[3]!.plannedStart = '2027-03-10';
    body.items[idx]!.stages[3]!.plannedEnd = '2027-03-01';
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields[`items.${idx}.stages.3`]).toBe('Início depois do fim em CT-01 · Montagem em campo.');
  });

  it('data inexistente é recusada com 400', async () => {
    const p = await planning();
    const body = okBody(p);
    body.items[0]!.stages[0]!.plannedEnd = '2027-02-31';
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid');
    const res2 = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, { ...okBody(p), contractDelivery: '2026-13-45' });
    expect(res2.statusCode).toBe(400);
  });

  it('stageId de outro projeto é recusado', async () => {
    const p = await planning();
    const body = okBody(p);
    body.items[0]!.stages[0]!.stageId = Object.values(w.projectB.stageIds)[0]!;
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields['items.0.stages.0']).toContain('não pertence');
  });

  it('nada é gravado se uma linha falha', async () => {
    const before = await planning();
    const body = okBody(before);
    body.items[0]!.stages[0]!.plannedStart = '2027-01-01';
    body.items[0]!.stages[0]!.plannedEnd = '2027-01-31';
    body.items[1]!.stages[0]!.weight += 1; // 2º item inválido
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, { ...body, contractDelivery: '2030-01-01' });
    expect(res.statusCode).toBe(400);
    expect(await planning()).toEqual(before);
  });

  it('planejamento válido é gravado', async () => {
    const p = await planning();
    const body = { ...okBody(p), contractDelivery: '2028-01-15' };
    body.items[0]!.stages[0]!.plannedStart = '2027-01-01';
    body.items[0]!.stages[0]!.plannedEnd = '2027-01-31';
    const res = await req(w.admin, 'PUT', `/api/projects/${w.projectA.id}/planning`, body);
    expect(res.statusCode).toBe(204);
    const after = await planning();
    expect(after.contractDelivery).toBe('2028-01-15');
    expect(after.items[0].stages[0].plannedEnd).toBe('2027-01-31');
  });

  it('líder lê o planejamento mas não altera', async () => {
    const p = await planning(w.leader);
    expect(p.items.length).toBeGreaterThan(0);
    const res = await req(w.leader, 'PUT', `/api/projects/${w.projectA.id}/planning`, okBody(p));
    expect(res.statusCode).toBe(403);
    expect((await req(w.clientUserA, 'GET', `/api/projects/${w.projectA.id}/planning`)).statusCode).toBe(403);
    expect((await req(w.clientUserB, 'GET', `/api/projects/${w.projectA.id}/planning`)).statusCode).toBe(404);
  });

  it('zona com itens não é excluída', async () => {
    const [z] = await zonesOf();
    const res = await req(w.admin, 'DELETE', `/api/zones/${z!.id}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('zone_not_empty');
    expect(res.json().error.message).toBe('Mova ou exclua os itens desta zona antes.');
  });

  it('cria, altera e exclui zona vazia', async () => {
    const c = await req(w.admin, 'POST', `/api/projects/${w.projectA.id}/zones`, { code: 'Z9', name: 'Nova' });
    expect(c.statusCode).toBe(201);
    const id = c.json().zone.id;
    expect((await req(w.admin, 'PATCH', `/api/zones/${id}`, { name: 'Outra' })).json().zone.name).toBe('Outra');
    expect((await req(w.admin, 'DELETE', `/api/zones/${id}`)).statusCode).toBe(204);
    expect((await req(w.leader, 'POST', `/api/projects/${w.projectA.id}/zones`, { code: 'Z8', name: 'x' })).statusCode).toBe(403);
  });

  it('tag repetida → 409 tag_taken', async () => {
    expect((await newItem({ tag: 'CT-01' })).json().error.code).toBe('tag_taken');
    expect((await newItem({ tag: 'YY-01' })).statusCode).toBe(201);
    const first = (await planning()).items[0].itemId;
    const res = await req(w.admin, 'PATCH', `/api/items/${first}`, { tag: 'YY-01' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toBe('Já existe um item com esta tag neste projeto.');
  });

  it('escrita avisa o tempo real', async () => {
    const got: RealtimeEvent[] = [];
    t.bus.subscribe(w.projectA.id, (e) => got.push(e));
    await newItem();
    expect(got).toEqual([{ type: 'structure', audience: 'all' }]);
  });

  it('item com peso 0 sai da média e pode ser excluído', async () => {
    const id = w.projectA.itemIds['CT-01']!;
    const res = await req(w.admin, 'PATCH', `/api/items/${id}`, { weight: 0 });
    expect(res.statusCode).toBe(200);
    const p = await planning();
    expect(p.items.find((i: { tag: string }) => i.tag === 'CT-01').weight).toBe(0);
    expect((await req(w.admin, 'PATCH', `/api/items/${id}`, { weight: -1 })).statusCode).toBe(400);
    expect((await req(w.admin, 'DELETE', `/api/items/${id}`)).statusCode).toBe(204);
  });

  it('item de outro projeto é 404 para quem não o vê', async () => {
    const id = w.projectB.itemIds['MR-01']!;
    expect((await req(w.leader, 'PATCH', `/api/items/${id}`, { name: 'x' })).statusCode).toBe(404);
  });
});
