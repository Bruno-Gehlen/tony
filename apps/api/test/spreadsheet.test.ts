import ExcelJS from 'exceljs';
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
  await t.db.update(projects).set({ code: 'A-0427' }).where(eq(projects.id, w.projectA.id));
  demo = await seedDemoProject(t.db, { accessOrgIds: [w.clientA.id], leaderIds: [w.leader.id] }, FIXTURE_PROJECT);
});
afterEach(async () => {
  await t?.close();
});

const get = async (who: { email: string }, url: string) =>
  t.app.inject({ method: 'GET', url, headers: await loginAs(t.app, who) });

const readBook = async (buf: Buffer) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
};

const upload = async (who: { email: string }, query: string, filename: string, content: Buffer | string) => {
  const boundary = '----tonoboundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
    Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const headers = { ...(await loginAs(t.app, who)), 'content-type': `multipart/form-data; boundary=${boundary}` };
  return t.app.inject({ method: 'POST', url: `/api/projects/${demo.projectId}/planning/import${query}`, headers, payload: body });
};

const template = async () => {
  const res = await get(w.admin, `/api/projects/${demo.projectId}/planning/template.xlsx`);
  expect(res.statusCode).toBe(200);
  return readBook(res.rawPayload);
};

const planningWb = async (edit: (rows: ExcelJS.Row[]) => void) => {
  const wb = await template();
  const ws = wb.getWorksheet('Planejamento')!;
  const rows: ExcelJS.Row[] = [];
  ws.eachRow((r) => rows.push(r));
  edit(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
};

const findRow = (rows: ExcelJS.Row[], tag: string, stage: string) =>
  rows.find((r) => r.getCell(1).value === tag && r.getCell(3).value === stage)!;

describe('exportação', () => {
  it('exportação abre e traz os números da tela', async () => {
    const res = await get(w.clientUserA, `/api/projects/${demo.projectId}/export.xlsx`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment; filename="UTM-0427-2026-12-13.xlsx"');
    const wb = await readBook(res.rawPayload);
    const itens = wb.getWorksheet('Itens')!;
    expect((itens.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Tag', 'Item', 'Zona', 'Etapa atual', 'Progresso (%)', 'Término previsto', 'Desvio (dias)', 'Situação', 'Atualizado em',
    ]);
    let ct: ExcelJS.Row | undefined;
    itens.eachRow((r) => {
      if (r.getCell(1).value === 'CT-01') ct = r;
    });
    expect(ct!.getCell(5).value).toBe(74);
    expect(ct!.getCell(8).value).toBe('Atenção');
    expect(ct!.getCell(6).numFmt).toBe('dd/mm/yyyy');
    const marcos = wb.getWorksheet('Marcos')!;
    expect(marcos.rowCount).toBe(9);
    expect((marcos.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Marco', 'Data planejada', 'Previsão', 'Data realizada', 'Situação', 'Observação',
    ]);
    const etapas = wb.getWorksheet('Etapas')!;
    expect((etapas.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Tag', 'Item', 'Etapa', 'Peso', 'Progresso (%)', 'Início planejado', 'Fim planejado', 'Previsão', 'Início real', 'Fim real',
    ]);
  });

  it('exportação não traz nota interna', async () => {
    const note = await t.app.inject({
      method: 'POST',
      url: `/api/items/${demo.itemIds['CT-01']}/notes`,
      headers: await loginAs(t.app, w.leader),
      payload: { text: 'falta parafuso M16', visibility: 'internal' },
    });
    expect(note.statusCode).toBe(201);
    for (const who of [w.clientUserA, w.admin]) {
      const res = await get(who, `/api/projects/${demo.projectId}/export.xlsx`);
      const wb = await readBook(res.rawPayload);
      const cells: string[] = [];
      wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => cells.push(String(c.value)))));
      expect(cells.some((c) => c.includes('parafuso'))).toBe(false);
    }
  });
});

describe('importação do planejamento', () => {
  it('modelo baixado, editado e importado (prévia)', async () => {
    const buf = await planningWb((rows) => {
      findRow(rows, 'CT-01', 'Montagem em campo').getCell(6).value = '30/01/2027';
    });
    const res = await upload(w.admin, '?apply=0', 'planejamento.xlsx', buf);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.errors).toEqual([]);
    expect(body.changes).toHaveLength(1);
    expect(body.changes[0]).toMatchObject({ tag: 'CT-01', stage: 'Montagem em campo', field: 'plannedEnd', after: '2027-01-30' });
    const [stage] = await t.db.select().from(itemStages).where(eq(itemStages.id, demo.stageIds['CT-01:3']!));
    expect(stage!.plannedEnd).not.toBe('2027-01-30');
  });

  it('importação com apply=1 grava', async () => {
    const buf = await planningWb((rows) => {
      findRow(rows, 'CT-01', 'Montagem em campo').getCell(6).value = '30/01/2027';
    });
    const res = await upload(w.admin, '?apply=1', 'planejamento.xlsx', buf);
    expect(res.statusCode).toBe(200);
    const [stage] = await t.db.select().from(itemStages).where(eq(itemStages.id, demo.stageIds['CT-01:3']!));
    expect(stage!.plannedEnd).toBe('2027-01-30');
  });

  it('CSV com ; e datas dd/mm/aaaa', async () => {
    const csv = 'Tag;Item;Etapa;Peso;Início planejado;Fim planejado\r\nct-01;x; montagem em campo ;40,0;01/01/2027;30/01/2027\r\n';
    const res = await upload(w.admin, '?apply=1', 'plano.csv', csv);
    expect(res.statusCode).toBe(200);
    expect(res.json().changes.map((c: { field: string }) => c.field).sort()).toEqual(['plannedEnd', 'plannedStart']);
    const [stage] = await t.db.select().from(itemStages).where(eq(itemStages.id, demo.stageIds['CT-01:3']!));
    expect(stage!.plannedStart).toBe('2027-01-01');
    expect(stage!.plannedEnd).toBe('2027-01-30');
  });

  it('tag desconhecida dá erro com o número da linha e não grava nada', async () => {
    const csv =
      'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\n' +
      'CT-01,x,Montagem em campo,40,01/01/2027,30/01/2027\n' +
      'XX-99,x,Projeto,10,01/01/2027,30/01/2027\n';
    const res = await upload(w.admin, '?apply=1', 'plano.csv', csv);
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('invalid_file');
    expect(body.errors[0]).toEqual({ row: 3, message: 'Linha 3: item XX-99 não existe neste projeto.' });
    const [stage] = await t.db.select().from(itemStages).where(eq(itemStages.id, demo.stageIds['CT-01:3']!));
    expect(stage!.plannedStart).not.toBe('2027-01-01');
  });

  it('etapa e data inválidas têm mensagens próprias', async () => {
    const csv =
      'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\n' +
      'CT-01,x,Inexistente,40,01/01/2027,30/01/2027\n' +
      'CT-01,x,Montagem em campo,40,32/13/2027,30/01/2027\n';
    const res = await upload(w.admin, '?apply=0', 'plano.csv', csv);
    expect(res.statusCode).toBe(400);
    expect(res.json().errors.map((e: { message: string }) => e.message)).toEqual([
      'Linha 2: etapa Inexistente não existe em CT-01.',
      'Linha 3: data inválida em Início planejado.',
    ]);
  });

  it('data fora de 2000–2100 ou serial enorme na planilha é erro da linha, não 500', async () => {
    const buf = await planningWb((rows) => {
      findRow(rows, 'CT-01', 'Montagem em campo').getCell(6).value = 1e12;
      findRow(rows, 'CT-01', 'Testes').getCell(6).value = 2_000_000;
    });
    const res = await upload(w.admin, '?apply=1', 'plano.xlsx', buf);
    expect(res.statusCode).toBe(400);
    expect(res.json().errors.map((e: { message: string }) => e.message.replace(/^Linha \d+: /, ''))).toEqual([
      'data inválida em Fim planejado.',
      'data inválida em Fim planejado.',
    ]);
    const csv = 'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\nCT-01,x,Montagem em campo,40,01/01/2027,30/01/3026\n';
    const r2 = await upload(w.admin, '?apply=1', 'plano.csv', csv);
    expect(r2.statusCode).toBe(400);
    expect(r2.json().errors[0].message).toBe('Linha 2: data inválida em Fim planejado.');
  });

  it('pesos que não somam 100 voltam com a mensagem do planejamento', async () => {
    const csv = 'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\nCT-01,x,Montagem em campo,50,,\n';
    const res = await upload(w.admin, '?apply=1', 'plano.csv', csv);
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('invalid');
    const key = Object.keys(body.error.fields).find((k) => /^items\.\d+\.stages$/.test(k));
    expect(body.error.fields[key!]).toContain('somam 110');
  });

  it('exige papel admin', async () => {
    const res = await upload(w.leader, '?apply=0', 'plano.csv', 'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\n');
    expect(res.statusCode).toBe(403);
  });

  it('arquivo acima de 5 MB responde 413', async () => {
    const res = await upload(w.admin, '?apply=0', 'plano.csv', Buffer.alloc(5 * 1024 * 1024 + 10, 'a'));
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toMatchObject({ code: 'too_large', message: 'Arquivo maior que 5 MB.' });
  });

  it('célula em branco mantém o valor atual', async () => {
    const csv = 'Tag,Item,Etapa,Peso,Início planejado,Fim planejado\nCT-01,x,Montagem em campo,,,\n';
    const res = await upload(w.admin, '?apply=1', 'plano.csv', csv);
    expect(res.statusCode).toBe(200);
    expect(res.json().changes).toEqual([]);
  });

  it('CSV em Windows-1252 com acentos', async () => {
    const csv = 'Tag;Item;Etapa;Peso;Início planejado;Fim planejado\r\nCIV-01;x;Fundação;20;01/01/2027;30/01/2027\r\n';
    const res = await upload(w.admin, '?apply=0', 'plano.csv', Buffer.from(csv, 'latin1'));
    expect(res.statusCode).toBe(200);
    expect(res.json().errors).toEqual([]);
    expect(res.json().changes.length).toBeGreaterThan(0);
  });
});
