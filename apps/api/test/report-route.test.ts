import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projects } from '../src/db/schema.js';
import { ReportBusyError, type PdfRenderer } from '../src/report/pdf.js';
import { seedWorld, type World } from './factories.js';
import { createTestContext, loginAs, type TestContext } from './helpers.js';

let t: TestContext;
let w: World;
let calls: { html: string; footerTemplate: string }[];
let fail: Error | null;

const fakePdf: PdfRenderer = {
  async render(html, opts) {
    if (fail) throw fail;
    calls.push({ html, footerTemplate: opts.footerTemplate });
    return Buffer.from('%PDF-fake');
  },
  async close() {},
};

beforeEach(async () => {
  calls = [];
  fail = null;
  t = await createTestContext({ pdf: fakePdf });
  w = await seedWorld(t.db);
  await t.db.update(projects).set({ code: 'A/0427' }).where(eq(projects.id, w.projectA.id));
});
afterEach(async () => {
  await t?.close();
});

const url = (periodo: string, projectId = w.projectA.id) => `/api/projects/${projectId}/report.pdf?periodo=${periodo}`;

describe('GET /report.pdf', () => {
  it('cliente do projeto gera o PDF de novembro', async () => {
    const res = await t.app.inject({ method: 'GET', url: url('2026-11'), headers: await loginAs(t.app, w.clientUserA) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('attachment; filename="UTM-A_0427-relatorio-2026-11.pdf"');
    expect(res.body).toBe('%PDF-fake');
    const [p] = await t.db.select({ name: projects.name }).from(projects).where(eq(projects.id, w.projectA.id));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.html).toContain(p!.name);
    expect(calls[0]!.html).toContain('@font-face');
    expect(calls[0]!.footerTemplate).toContain('Projeto A/0427 · novembro de 2026 · página');
  });

  it('"desde o início" leva a data de hoje no nome', async () => {
    const res = await t.app.inject({ method: 'GET', url: url('inicio'), headers: await loginAs(t.app, w.clientUserA) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment; filename="UTM-A_0427-relatorio-inicio-ate-2026-12-13.pdf"');
  });

  it('período inválido → 400', async () => {
    const res = await t.app.inject({ method: 'GET', url: url('xyz'), headers: await loginAs(t.app, w.clientUserA) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_period');
    expect(calls).toHaveLength(0);
  });

  it('cliente de outro projeto → 404', async () => {
    const res = await t.app.inject({ method: 'GET', url: url('2026-11'), headers: await loginAs(t.app, w.clientUserB) });
    expect(res.statusCode).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('renderer ocupado → 503 report_busy', async () => {
    fail = new ReportBusyError();
    const res = await t.app.inject({ method: 'GET', url: url('2026-11'), headers: await loginAs(t.app, w.clientUserA) });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toEqual({
      code: 'report_busy',
      message: 'Muitos relatórios sendo gerados agora; tente de novo em alguns segundos.',
    });
  });

  it('sem login → 401', async () => {
    const res = await t.app.inject({ method: 'GET', url: url('2026-11') });
    expect(res.statusCode).toBe(401);
  });
});
