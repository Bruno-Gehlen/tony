import { summarizeProject, type SessionUser } from '@tony/shared';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { and, eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clientPendings,
  itemStages,
  items,
  milestones,
  photos,
  progressSnapshots,
  projects,
  users,
  zones,
} from '../src/db/schema.js';
import { buildReportData } from '../src/report/data.js';
import { seedDemoProject } from '../src/seed/demo.js';
import { loadProjectCalc } from '../src/services/project-data.js';
import { upsertTodaySnapshots } from '../src/services/snapshots.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let demo: Awaited<ReturnType<typeof seedDemoProject>>;
let client: SessionUser;

const ANTES = new Date('2026-06-02T12:00:00Z');

async function sessionUser(id: string): Promise<SessionUser> {
  const [u] = await t.db
    .select({ id: users.id, orgId: users.orgId, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, id));
  return u!;
}

beforeEach(async () => {
  t = await createTestContext();
  w = await seedWorld(t.db);
  await t.db.update(projects).set({ code: 'A-0427' }).where(eq(projects.id, w.projectA.id));
  demo = await seedDemoProject(t.db, { accessOrgIds: [w.clientA.id], leaderIds: [w.leader.id] }, FIXTURE_PROJECT);
  // tudo do projeto de demonstração "existe desde o contrato" (o banco grava a hora real)
  await t.db.update(projects).set({ createdAt: ANTES }).where(eq(projects.id, demo.projectId));
  await t.db.update(zones).set({ createdAt: ANTES }).where(eq(zones.projectId, demo.projectId));
  await t.db.update(items).set({ createdAt: ANTES }).where(eq(items.projectId, demo.projectId));
  await t.db.update(clientPendings).set({ createdAt: ANTES }).where(eq(clientPendings.projectId, demo.projectId));
  client = await sessionUser(w.clientUserA.id);
});
afterEach(async () => {
  await t?.close();
});

const report = (period: string, user: SessionUser = client) => buildReportData(t.app, user, demo.projectId, period);

async function projectSnapshot(date: string) {
  const [row] = await t.db
    .select()
    .from(progressSnapshots)
    .where(and(eq(progressSnapshots.projectId, demo.projectId), eq(progressSnapshots.date, date), eq(progressSnapshots.scope, 'project')));
  return row!;
}

describe('dados do relatório', () => {
  it('mês atual usa os mesmos números do modo Dados', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/projects/${demo.projectId}/overview`,
      headers: await loginAs(t.app, w.clientUserA),
    });
    const ov = res.json();
    const data = await report('2026-12');
    expect(data.period).toMatchObject({ kind: 'month', month: '2026-12', end: '2026-12-13', closed: false });
    expect(data.overall.end).toBe(ov.summary.percent);
    expect(data.overall.planned).toBe(ov.summary.plannedPercent);
    expect(data.overall.forecastDelivery).toBe(ov.summary.forecastDelivery);
    expect(data.overall.deliveryDeviationDays).toBe(ov.summary.deliveryDeviationDays);
    expect(data.items).toHaveLength(ov.items.length);
    for (const it of ov.items) {
      const mine = data.items.find((i) => i.id === it.id)!;
      expect(mine.end, it.tag).toBe(it.percent);
      expect(mine.stageToday).toBe(it.currentStageName);
      expect(mine.situationToday).toBe(it.situation);
    }
    for (const z of ov.zones) expect(data.zones.find((x) => x.id === z.id)!.end).toBe(z.percent);
    const fs = ov.fieldSchedule as { zoneId: string; situation: string | null }[];
    for (const f of fs) expect(data.zones.find((x) => x.id === f.zoneId)!.situationToday).toBe(f.situation);
    expect(data.curve.length).toBeGreaterThan(0);
    expect(data.curve.every((p) => p.date <= '2026-12-13')).toBe(true);
    expect(data.project).toMatchObject({ id: demo.projectId, code: '0427', name: 'UTM Cliente Exemplo', clientNames: ['Prefeitura A'] });
    expect(data.factoryName).toBe('Fábrica');
    expect(data.signer).toEqual({ name: null, role: null, registry: null });
    expect(data.issuedAt).toEqual(t.clock.now);
  });

  it('mês fechado usa o snapshot do último dia (relógio já em 01/12 de madrugada em Brasília)', async () => {
    await upsertTodaySnapshots(t.db, demo.projectId, '2026-10-31');
    await t.db.update(itemStages).set({ percent: 100 }).where(eq(itemStages.id, demo.stageIds['CT-01:4']!));
    await upsertTodaySnapshots(t.db, demo.projectId, '2026-11-30');
    t.clock.set('2026-12-01T03:30:00Z');
    const oct = await projectSnapshot('2026-10-31');
    const nov = await projectSnapshot('2026-11-30');
    expect(nov.actual).not.toBe(oct.actual);

    const data = await report('2026-11');
    expect(data.period).toMatchObject({ month: '2026-11', end: '2026-11-30', closed: true });
    expect(data.overall.end).toBe(nov.actual);
    expect(data.overall.planned).toBe(nov.planned);
    expect(data.overall.advance).toBeCloseTo(nov.actual! - oct.actual!, 9);
    expect(data.curve.every((p) => p.date <= '2026-11-30')).toBe(true);
    const ct = data.items.find((i) => i.tag === 'CT-01')!;
    expect(ct.end).toEqual(expect.any(Number));
    expect(ct.advance).toBeGreaterThan(0);
  });

  it('sem snapshot: realizado vira traço; planejado sai do plano', async () => {
    const data = await report('2026-11');
    expect(data.overall.end).toBeNull();
    expect(data.overall.advance).toBeNull();
    expect(data.overall.planned).toEqual(expect.any(Number));
    expect(data.items.length).toBeGreaterThan(0);
    for (const i of data.items) {
      expect(i.end).toBeNull();
      expect(i.planned).toEqual(expect.any(Number));
      expect(i.advance).toBeNull();
    }
    for (const z of data.zones) expect(z.end).toBeNull();
  });

  it('mês fechado: planejado pelo plano atual no fim do período, igual à curva (replanejado depois)', async () => {
    await upsertTodaySnapshots(t.db, demo.projectId, '2026-11-30');
    const nov = await projectSnapshot('2026-11-30');
    // replanejamento depois do período: todas as etapas empurradas para 2027
    await t.db
      .update(itemStages)
      .set({ plannedStart: '2027-01-04', plannedEnd: '2027-03-01' })
      .where(inArray(itemStages.itemId, Object.values(demo.itemIds)));

    const data = await report('2026-11');
    expect(data.overall.end).toBe(nov.actual);
    const point = data.curve.find((p) => p.date === '2026-11-30');
    expect(point).toBeDefined();
    expect(data.curve.at(-1)!.date).toBe('2026-11-30');
    expect(data.overall.planned).toBe(point!.planned);
    expect(data.overall.planned).toBe(0);
    expect(nov.planned).not.toBe(0);
    const { input } = await loadProjectCalc(t.db, demo.projectId, '2026-12-13');
    const atEnd = summarizeProject({ ...input, today: '2026-11-30' });
    for (const i of data.items) expect(i.planned, i.tag).toBe(atEnd.items.find((x) => x.id === i.id)!.plannedPercent);
    for (const z of data.zones) expect(z.planned).toBe(atEnd.zones.find((x) => x.id === z.id)!.plannedPercent);
  });

  it('mês só com histórico manual (sem planejado no snapshot): planejado ainda é número', async () => {
    await t.db.insert(progressSnapshots).values({
      projectId: demo.projectId, date: '2026-11-30', scope: 'project', scopeId: demo.projectId, actual: 35, planned: null, source: 'manual',
    });
    const data = await report('2026-11');
    expect(data.overall.end).toBe(35);
    expect(data.overall.planned).toEqual(expect.any(Number));
    expect(data.overall.planned).toBe(data.curve.find((p) => p.date === '2026-11-30')!.planned);
  });

  it('mês fechado deixa de fora zonas e itens criados depois do fim (dia de Brasília)', async () => {
    const [zona] = await t.db.select().from(zones).where(eq(zones.projectId, demo.projectId)).limit(1);
    const doZona = (await t.db.select().from(items).where(eq(items.zoneId, zona!.id))).map((i) => i.id);
    expect(doZona.length).toBeGreaterThan(0);
    await t.db.update(zones).set({ createdAt: new Date('2026-12-05T12:00:00Z') }).where(eq(zones.id, zona!.id));
    await t.db.update(items).set({ createdAt: new Date('2026-12-05T12:00:00Z') }).where(inArray(items.id, doZona));
    // 30/11 às 23:00 em Brasília: ainda é de novembro
    const limite = Object.values(demo.itemIds).find((id) => !doZona.includes(id))!;
    await t.db.update(items).set({ createdAt: new Date('2026-12-01T02:00:00Z') }).where(eq(items.id, limite));
    await upsertTodaySnapshots(t.db, demo.projectId, '2026-11-30');

    const nov = await report('2026-11');
    expect(nov.zones.map((z) => z.id)).not.toContain(zona!.id);
    for (const id of doZona) expect(nov.items.map((i) => i.id)).not.toContain(id);
    expect(nov.items.map((i) => i.id)).toContain(limite);
    const dec = await report('2026-12');
    expect(dec.zones.map((z) => z.id)).toContain(zona!.id);
    for (const id of doZona) expect(dec.items.map((i) => i.id)).toContain(id);
    const all = await report('inicio');
    for (const id of doZona) expect(all.items.map((i) => i.id)).toContain(id);
  });

  it('item criado no mês começa em zero; item antigo sem snapshot no começo fica sem avanço', async () => {
    const novo = demo.itemIds['CT-01']!;
    const antigo = demo.itemIds['MR-01']!;
    await t.db.update(items).set({ createdAt: new Date('2026-11-10T13:00:00Z') }).where(eq(items.id, novo));
    const snap = (date: string, scopeId: string, actual: number) => ({
      projectId: demo.projectId, date, scope: 'item' as const, scopeId, actual, planned: 40, source: 'manual' as const,
    });
    await t.db.insert(progressSnapshots).values([snap('2026-11-30', novo, 25), snap('2026-11-30', antigo, 60)]);
    const data = await report('2026-11');
    const n = data.items.find((i) => i.id === novo)!;
    expect(n.end).toBe(25);
    expect(n.advance).toBe(25);
    const a = data.items.find((i) => i.id === antigo)!;
    expect(a.end).toBe(60);
    expect(a.advance).toBeNull();
  });

  it('desde o início: avanço = posição de hoje', async () => {
    const data = await report('inicio');
    expect(data.period).toMatchObject({ kind: 'inicio', end: '2026-12-13' });
    expect(data.overall.end).not.toBeNull();
    expect(data.overall.advance).toBe(data.overall.end);
    for (const i of data.items) expect(i.advance).toBe(i.end);
  });

  it('marcos pelo fim do período', async () => {
    await upsertTodaySnapshots(t.db, demo.projectId, '2026-10-31');
    await t.db
      .update(milestones)
      .set({ plannedDate: '2026-11-20', forecastDate: null, actualDate: '2026-12-05' })
      .where(and(eq(milestones.projectId, demo.projectId), eq(milestones.name, 'Montagem concluída')));
    const nov = await report('2026-11');
    const dec = await report('2026-12');
    const pick = (d: typeof nov, name: string) => d.milestones.find((m) => m.name === name)!;
    expect(pick(nov, 'Montagem concluída').state).toBe('late');
    expect(pick(dec, 'Montagem concluída')).toMatchObject({ state: 'done', actualDate: '2026-12-05' });
    expect(pick(nov, 'Contrato assinado').state).toBe('done');
    expect(pick(nov, 'Entrega e operação assistida').state).toBe('planned');
    expect(nov.milestones.map((m) => m.name)[0]).toBe('Contrato assinado');
  });

  it('pendências do período', async () => {
    const [resolvida] = await t.db
      .insert(clientPendings)
      .values({
        projectId: demo.projectId, title: 'Resolvida em novembro', owner: 'Prefeitura', dueDate: '2026-11-15',
        status: 'done', resolvedAt: new Date('2026-11-10T15:00:00Z'), createdAt: new Date('2026-10-01T12:00:00Z'),
      })
      .returning();
    await t.db.insert(clientPendings).values([
      {
        // resolvida em 01/12 às 01:00 de Brasília: em novembro ainda estava aberta
        projectId: demo.projectId, title: 'Resolvida em dezembro', owner: 'Prefeitura', dueDate: '2026-11-20',
        status: 'done', resolvedAt: new Date('2026-12-01T04:00:00Z'), createdAt: new Date('2026-10-01T12:00:00Z'),
      },
      {
        projectId: demo.projectId, title: 'Criada em dezembro', owner: 'Prefeitura', dueDate: '2026-12-30',
        status: 'open', createdAt: new Date('2026-12-02T12:00:00Z'),
      },
    ]);
    const nov = await report('2026-11');
    const dec = await report('2026-12');
    const state = (d: typeof nov, title: string) => d.pendings.find((p) => p.title.startsWith(title))?.state;
    expect(state(nov, 'Ligação de energia')).toBe('open');
    expect(state(nov, resolvida!.title)).toBe('resolved_in_period');
    expect(state(dec, resolvida!.title)).toBeUndefined();
    expect(state(nov, 'Resolvida em dezembro')).toBe('open');
    expect(state(dec, 'Resolvida em dezembro')).toBe('resolved_in_period');
    expect(state(nov, 'Criada em dezembro')).toBeUndefined();
    expect(state(dec, 'Criada em dezembro')).toBe('open');
    // concluída sem data de resolução (anterior à mudança): fora de qualquer período
    expect(state(nov, 'Acesso viário')).toBeUndefined();
    expect(state(dec, 'Acesso viário')).toBeUndefined();
    const all = await report('inicio');
    expect(state(all, resolvida!.title)).toBe('resolved_in_period');
    expect(state(all, 'Acesso viário')).toBeUndefined();
  });

  it('feed só do período, em ordem de data, nunca nota interna', async () => {
    const headers = async () => loginAs(t.app, w.leader);
    const note = async (at: string, tag: string, text: string, visibility: 'client' | 'internal') => {
      t.clock.set(at);
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/items/${demo.itemIds[tag]}/notes`,
        headers: await headers(),
        payload: { text, visibility },
      });
      expect(res.statusCode).toBe(201);
    };
    await note('2026-10-20T15:00:00Z', 'CT-01', 'Nota de outubro', 'client');
    await note('2026-11-10T15:00:00Z', 'CT-01', 'Nota para o cliente', 'client');
    await note('2026-11-10T15:05:00Z', 'CT-01', 'SEGREDO interno', 'internal');
    await note('2026-11-20T15:00:00Z', 'MR-01', 'Outra de novembro', 'client');
    // 30/11 às 23:30 em Brasília: ainda novembro
    await note('2026-12-01T02:30:00Z', 'MR-01', 'Fim de novembro', 'client');
    await note('2026-12-05T15:00:00Z', 'MR-01', 'Nota de dezembro', 'client');
    t.clock.set('2026-12-13T15:00:00Z');

    const nov = await report('2026-11');
    expect(nov.feed.map((f) => f.clientNote)).toEqual(['Nota para o cliente', 'Outra de novembro', 'Fim de novembro']);
    expect(nov.feed[0]).toMatchObject({ itemTag: 'CT-01', zoneId: expect.any(String), itemName: expect.any(String) });
    expect(JSON.stringify(nov.feed)).not.toContain('SEGREDO');
    const all = await report('inicio');
    expect(all.feed.map((f) => f.clientNote)).toEqual([
      'Nota de outubro', 'Nota para o cliente', 'Outra de novembro', 'Fim de novembro', 'Nota de dezembro',
    ]);
    expect(JSON.stringify(all)).not.toContain('SEGREDO');
  });

  describe('fotos', () => {
    let n = 0;
    const addPhoto = async (opts: { takenAt: string | null; createdAt?: string; status?: 'ready' | 'pending'; caption?: string }) => {
      n += 1;
      const thumbKey = `projects/${demo.projectId}/photos/p${n}/thumb.webp`;
      await t.storage.put(thumbKey, Buffer.from(`foto-${n}`), 'image/webp');
      const [row] = await t.db
        .insert(photos)
        .values({
          projectId: demo.projectId,
          itemId: demo.itemIds['CT-01']!,
          status: opts.status ?? 'ready',
          originalKey: `k${n}`,
          thumbKey,
          contentType: 'image/jpeg',
          sizeBytes: 10,
          caption: opts.caption ?? `foto ${n}`,
          takenAt: opts.takenAt ? new Date(opts.takenAt) : null,
          createdAt: opts.createdAt ? new Date(opts.createdAt) : new Date('2026-12-10T12:00:00Z'),
          uploadedBy: w.leader.id,
        })
        .returning();
      return { ...row!, body: `foto-${n}` };
    };

    it('só do período, até 12, as mais recentes primeiro', async () => {
      const nov: Awaited<ReturnType<typeof addPhoto>>[] = [];
      for (let d = 2; d <= 13; d++) nov.push(await addPhoto({ takenAt: `2026-11-${String(d).padStart(2, '0')}T15:00:00Z` }));
      const semData = await addPhoto({ takenAt: null, createdAt: '2026-11-20T15:00:00Z', caption: 'sem data' });
      await addPhoto({ takenAt: '2026-10-30T15:00:00Z', caption: 'outubro' });
      await addPhoto({ takenAt: '2026-11-25T15:00:00Z', status: 'pending', caption: 'pendente' });

      const data = await report('2026-11');
      expect(data.photos).toHaveLength(12);
      expect(data.photos[0]).toMatchObject({
        caption: 'sem data',
        date: '2026-11-20T15:00:00.000Z',
        itemName: expect.any(String),
        dataUri: `data:image/webp;base64,${Buffer.from(semData.body).toString('base64')}`,
      });
      const captions = data.photos.map((p) => p.caption);
      expect(captions).not.toContain('outubro');
      expect(captions).not.toContain('pendente');
      expect(captions).not.toContain(nov[0]!.caption); // a mais antiga cai
      expect(captions).toContain(nov[1]!.caption);
    });

    it('miniatura ausente é pulada', async () => {
      const a = await addPhoto({ takenAt: '2026-11-10T15:00:00Z', caption: 'fica' });
      const b = await addPhoto({ takenAt: '2026-11-11T15:00:00Z', caption: 'sumiu' });
      await t.storage.delete(b.thumbKey!);
      const data = await report('2026-11');
      expect(data.photos.map((p) => p.caption)).toEqual([a.caption]);
    });
  });

  it('acesso: cliente de outro projeto 404; líder do projeto ok', async () => {
    await expect(report('2026-12', await sessionUser(w.clientUserB.id))).rejects.toMatchObject({ status: 404 });
    await expect(report('2026-12', await sessionUser(w.otherLeader.id))).rejects.toMatchObject({ status: 404 });
    const data = await report('2026-12', await sessionUser(w.leader.id));
    expect(data.project.id).toBe(demo.projectId);
    await expect(report('2027-01')).rejects.toMatchObject({ status: 400, code: 'invalid_period' });
  });
});
