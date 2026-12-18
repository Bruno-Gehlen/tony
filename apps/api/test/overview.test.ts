import { displayPercent } from '@tony/shared';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { itemStages, projects } from '../src/db/schema.js';
import { seedDemoProject } from '../src/seed/demo.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let demo: Awaited<ReturnType<typeof seedDemoProject>>;

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
  // o mundo de teste já usa o código 0427; o projeto de demonstração entra com o código original
  await t.db.update(projects).set({ code: 'A-0427' }).where(eq(projects.id, w.projectA.id));
  demo = await seedDemoProject(t.db, { accessOrgIds: [w.clientA.id], leaderIds: [w.leader.id] }, FIXTURE_PROJECT);
});
afterEach(async () => {
  await t?.close();
});

const MIN = 60_000;

const req = async (who: { email: string }, method: 'GET' | 'PATCH' | 'POST', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: await loginAs(t.app, who), payload: payload as object });

const overview = async (who: { email: string } = w.clientUserA) => {
  const res = await req(who, 'GET', `/api/projects/${demo.projectId}/overview`);
  expect(res.statusCode).toBe(200);
  return res.json();
};

const itemByTag = (body: { items: { tag: string }[] }, tag: string) => body.items.find((i) => i.tag === tag) as Record<string, unknown>;

describe('visão geral', () => {
  it('números do projeto de demonstração', async () => {
    const body = await overview();
    expect(displayPercent(body.summary.percent)).toBe('63');
    const z3 = body.zones.find((z: { code: string }) => z.code === 'Z3');
    expect(displayPercent(z3.percent)).toBe('55');
    expect(z3.itemCount).toBe(4);
    const ct = itemByTag(body, 'CT-01');
    expect(ct.percent).toBe(74);
    expect(ct.currentStageName).toBe('Montagem em campo');
    expect(ct.stages).toHaveLength(5);
    const civ = itemByTag(body, 'CIV-01');
    expect(civ.deviationDays).toBe(8);
    expect(civ.situation).toBe('late');
    expect(body.project).toMatchObject({
      code: '0427',
      status: 'assembly',
      statusLabel: 'Montagem',
      contractDelivery: '2027-03-15',
      showDemoModel: true,
      lastUpdateAt: null,
    });
  });

  it('indicadores', async () => {
    const { kpis } = await overview();
    expect(kpis.equipment).toEqual({ assembled: 2, total: 12, assembling: 4, inTransit: 2 });
    expect(kpis.delivery).toEqual({ forecast: '2027-03-19', contract: '2027-03-15', deviationDays: 4, daysLeft: 96 });
    expect(kpis.pendings).toEqual({ open: 2, dueIn7Days: 1 });
    expect(kpis.progress.deltaPp).toBeCloseTo(kpis.progress.percent - kpis.progress.plannedPercent, 9);
    expect(kpis.progress.spark.length).toBeGreaterThan(0);
    expect(kpis.progress.spark.at(-1)).toBeCloseTo(kpis.progress.percent, 9);
    expect(kpis.civil.percent).toBe(91);
    expect(kpis.civil.remaining).toEqual([
      'Fechamento lateral (40% feito)',
      'Piso industrial — juntas e acabamento',
      'Calhas e drenagem pluvial',
    ]);
  });

  it('pendências marcam prazo próximo e atraso', async () => {
    const { pendings } = await overview();
    const by = (title: string) => pendings.find((p: { title: string }) => p.title.startsWith(title));
    expect(by('Ligação de energia')).toMatchObject({ status: 'open', dueSoon: true, overdue: false });
    expect(by('Licença de operação')).toMatchObject({ dueSoon: false, overdue: false });
    expect(by('Acesso viário')).toMatchObject({ status: 'done', dueSoon: false, overdue: false });
    t.clock.set('2026-12-22T15:00:00Z');
    const later = await overview();
    expect(later.pendings.find((p: { title: string }) => p.title.startsWith('Ligação')).overdue).toBe(true);
  });

  it('funil de etapas', async () => {
    const { stageFunnel } = await overview();
    expect(stageFunnel.map((b: { label: string; count: number }) => [b.label, b.count])).toEqual([
      ['Projeto', 0],
      ['Fabricação', 4],
      ['Transporte', 2],
      ['Montagem em campo', 4],
      ['Testes', 1],
      ['Concluído', 1],
    ]);
    expect(stageFunnel.at(-1).itemIds).toEqual([demo.itemIds['MR-01']]);
  });

  it('marcos', async () => {
    const { milestones } = await overview();
    const status = (name: string) => milestones.find((m: { name: string }) => m.name === name).status;
    expect(status('Montagem concluída')).toBe('at_risk');
    expect(status('Contrato assinado')).toBe('done');
    expect(status('Testes e comissionamento')).toBe('on_track');
    expect(milestones[0].name).toBe('Contrato assinado');
  });

  it('cronograma de campo por zona', async () => {
    const { fieldSchedule, zones } = await overview();
    expect(fieldSchedule).toHaveLength(6);
    const z3 = zones.find((z: { code: string }) => z.code === 'Z3');
    const row = fieldSchedule.find((r: { zoneId: string }) => r.zoneId === z3.id);
    // fim planejado = maior fim da última etapa (BR-01, 05/02); previsão = maior fim previsto (BR-01, 12/02)
    expect(row).toMatchObject({ plannedEnd: '2027-02-05', forecastEnd: '2027-02-12', deviationDays: 7, situation: 'late' });
  });

  it('item não concluído com fim vencido e sem previsão nova: previsão efetiva é hoje', async () => {
    const itemId = demo.itemIds['BR-01']!;
    const stages = await t.db.select().from(itemStages).where(eq(itemStages.itemId, itemId));
    const last = stages.sort((a, b) => a.position - b.position).at(-1)!;
    await t.db.update(itemStages).set({ plannedEnd: '2026-12-01', forecastEnd: null }).where(eq(itemStages.id, last.id));
    const body = await overview();
    const br = itemByTag(body, 'BR-01');
    expect(br).toMatchObject({ forecastEnd: '2026-12-13', deviationDays: 12, situation: 'late' });
    const z3 = body.zones.find((z: { code: string }) => z.code === 'Z3');
    const row = body.fieldSchedule.find((r: { zoneId: string }) => r.zoneId === z3.id);
    expect(row.forecastEnd).toBe('2027-01-30'); // os outros itens da zona terminam depois de hoje
  });

  it('item com peso 0 não conta', async () => {
    const res = await req(w.admin, 'PATCH', `/api/items/${demo.itemIds['CT-01']}`, { weight: 0 });
    expect(res.statusCode).toBe(200);
    const body = await overview();
    const byTag = (tag: string) => itemByTag(body, tag).percent as number;
    const z3 = body.zones.find((z: { code: string }) => z.code === 'Z3');
    expect(z3.percent).toBeCloseTo((byTag('EC-01') + byTag('BR-01') + byTag('SM-01')) / 3, 9);
    expect(z3.itemCount).toBe(4);
  });

  it('item e projeto mostram a última atualização', async () => {
    t.clock.set('2026-12-13T16:00:00Z');
    await req(w.leader, 'PATCH', `/api/stages/${demo.stageIds['CT-01:3']}`, { percent: 70 });
    const body = await overview();
    expect(itemByTag(body, 'CT-01').updatedAt).toBe('2026-12-13T16:00:00.000Z');
    expect(itemByTag(body, 'EC-01').updatedAt).toBeNull();
    expect(body.project.lastUpdateAt).toBe('2026-12-13T16:00:00.000Z');
    expect(body.feed).toHaveLength(1);
    expect(body.feed[0]).toMatchObject({
      itemId: demo.itemIds['CT-01'],
      itemTag: 'CT-01',
      itemName: 'Cabine de triagem',
      user: { name: 'Lia Líder' },
      summary: 'Montagem em campo 60% → 70%',
      clientNote: null,
      photos: [],
    });
  });
});

describe('detalhe do item', () => {
  it('traz tarefas abertas e concluídas, com quem concluiu', async () => {
    const res = await req(w.clientUserA, 'GET', `/api/items/${demo.itemIds['CT-01']}`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.item).toMatchObject({ id: demo.itemIds['CT-01'], tag: 'CT-01', percent: 74 });
    expect(body.tasks.todo.map((x: { text: string }) => x.text)).toEqual([
      'Fechamento lateral e janelas',
      'Elétrica, iluminação e exaustão',
      'Calhas de descarte para as baias',
      'Escada de acesso',
    ]);
    expect(body.tasks.done).toHaveLength(3);
    expect(body.tasks.done[0]).toMatchObject({ text: 'Pilares e estrutura metálica montados', doneBy: { name: 'Lia Líder' } });
    expect(body.photos).toEqual([]);
  });

  it('cliente não vê nota interna no detalhe', async () => {
    const url = `/api/items/${demo.itemIds['CT-01']}/notes`;
    expect((await req(w.leader, 'POST', url, { text: 'Fornecedor atrasou as janelas', visibility: 'internal' })).statusCode).toBe(201);
    expect((await req(w.leader, 'POST', url, { text: 'Janelas chegam na sexta', visibility: 'client' })).statusCode).toBe(201);
    const notes = async (who: { email: string }) =>
      (await req(who, 'GET', `/api/items/${demo.itemIds['CT-01']}`)).json().notes as { text: string; visibility: string }[];
    const client = await notes(w.clientUserA);
    expect(client).toHaveLength(1);
    expect(client[0]).toMatchObject({ text: 'Janelas chegam na sexta', visibility: 'client', author: { name: 'Lia Líder' } });
    expect(await notes(w.leader)).toHaveLength(2);
    expect(JSON.stringify((await overview()).feed)).not.toContain('Fornecedor');
  });
});

describe('isolamento', () => {
  it('cliente de outra prefeitura → 404 em overview, curve, feed e item', async () => {
    const urls = [
      `/api/projects/${demo.projectId}/overview`,
      `/api/projects/${demo.projectId}/curve`,
      `/api/projects/${demo.projectId}/feed`,
      `/api/items/${demo.itemIds['CT-01']}`,
      `/api/items/${demo.itemIds['CT-01']}/history`,
    ];
    for (const url of urls) {
      const res = await req(w.clientUserB, 'GET', url);
      expect(res.statusCode, url).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
    for (const url of urls) {
      // controle positivo: quem enxerga o projeto recebe 200 na mesma URL (histórico exige escrita: líder)
      const who = url.endsWith('/history') ? w.leader : w.clientUserA;
      expect((await req(who, 'GET', url)).statusCode, url).toBe(200);
    }
  });
});

describe('feed', () => {
  it('feed paginado do mais novo para o mais antigo', async () => {
    const tags = ['CT-01', 'EC-01', 'SM-01'];
    for (const [i, tag] of tags.entries()) {
      t.clock.set(new Date(Date.parse('2026-12-13T12:00:00Z') + i * 40 * MIN).toISOString());
      const res = await req(w.leader, 'PATCH', `/api/stages/${demo.stageIds[`${tag}:${tag === 'SM-01' ? 2 : 3}`]}`, { percent: 90 });
      expect(res.statusCode).toBe(200);
    }
    const page1 = (await req(w.clientUserA, 'GET', `/api/projects/${demo.projectId}/feed?limit=2`)).json();
    expect(page1.feed.map((f: { itemTag: string }) => f.itemTag)).toEqual(['SM-01', 'EC-01']);
    expect(page1.nextBefore).toBe(page1.feed[1].endedAt);
    const page2 = (
      await req(w.clientUserA, 'GET', `/api/projects/${demo.projectId}/feed?limit=2&before=${encodeURIComponent(page1.nextBefore)}`)
    ).json();
    expect(page2.feed.map((f: { itemTag: string }) => f.itemTag)).toEqual(['CT-01']);
    expect(page2.nextBefore).toBeNull();
  });

  it('parâmetro inválido responde 400', async () => {
    const res = await req(w.clientUserA, 'GET', `/api/projects/${demo.projectId}/feed?before=ontem`);
    expect(res.statusCode).toBe(400);
  });
});
