import { afterEach, describe, expect, it } from 'vitest';
import { createChromiumRenderer, ReportBusyError, type PdfRenderer } from '../src/report/pdf.js';

const HTML = `<!doctype html><html><head><style>@page{size:A4;margin:14mm 14mm 18mm}section{break-after:page}</style></head>
<body>${[1, 2, 3].map((n) => `<section><h1>Página ${n}</h1><p>Relatório de teste.</p></section>`).join('')}</body></html>`;
const FOOTER = '<div style="width:100%;font-size:8px;text-align:center">página <span class="pageNumber"></span> de <span class="totalPages"></span></div>';

let renderers: PdfRenderer[] = [];
const make = (opts: Parameters<typeof createChromiumRenderer>[0] = {}) => {
  const r = createChromiumRenderer(opts);
  renderers.push(r);
  return r;
};

afterEach(async () => {
  await Promise.all(renderers.map((r) => r.close()));
  renderers = [];
});

describe('createChromiumRenderer (Chromium real)', () => {
  it('gera um PDF de 3 páginas', async () => {
    const buf = await make().render(HTML, { footerTemplate: FOOTER });
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(3 * 1024);
    expect(buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)).toHaveLength(3);
  }, 60_000);

  it('terceira geração simultânea com maxConcurrent 2 → ReportBusyError', async () => {
    const r = make({ maxConcurrent: 2 });
    const results = await Promise.allSettled([1, 2, 3].map(() => r.render(HTML, { footerTemplate: FOOTER })));
    const rejected = results.filter((x) => x.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ReportBusyError);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(2);
  }, 60_000);

  it('tempo estourado → ReportBusyError', async () => {
    await expect(make({ timeoutMs: 1 }).render(HTML, { footerTemplate: FOOTER })).rejects.toBeInstanceOf(ReportBusyError);
  }, 60_000);

  it('depois de close(), um novo render reabre o navegador', async () => {
    const r = make();
    await r.render(HTML, { footerTemplate: FOOTER });
    await r.close();
    const buf = await r.render(HTML, { footerTemplate: FOOTER });
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  }, 60_000);
});
