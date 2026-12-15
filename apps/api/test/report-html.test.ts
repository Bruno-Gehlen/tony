import { describe, expect, it } from 'vitest';
import type { ReportData } from '../src/report/data.js';
import { loadFontCss } from '../src/report/fonts.js';
import { renderReportHtml, reportFooterTemplate } from '../src/report/html.js';

const closed = {
  kind: 'month',
  month: '2026-11',
  start: '2026-11-01',
  end: '2026-11-30',
  closed: true,
  label: 'novembro de 2026',
} as const;
const current = { ...closed, month: '2026-12', start: '2026-12-01', end: '2026-12-14', closed: false, label: 'dezembro de 2026' } as const;

function sample(over: Partial<ReportData> = {}): ReportData {
  return {
    project: {
      id: 'p1',
      code: 'P-001',
      name: 'UTM Cliente Exemplo',
      city: 'Campinas',
      state: 'SP',
      contractDelivery: '2027-02-01',
      clientNames: ['Prefeitura X', 'Consórcio Y'],
    },
    factoryName: 'Fábrica Vireo Ltda',
    signer: { name: 'Maria Souza', role: 'Engenheira', registry: 'CREA 123456/SP' },
    period: closed,
    issuedAt: new Date('2026-12-14T13:32:00Z'),
    overall: { end: 42.4, planned: 50, advance: 12, forecastDelivery: '2027-02-10', deliveryDeviationDays: 9 },
    curve: [
      { date: '2026-10-01', planned: 0, actual: 0 },
      { date: '2026-10-31', planned: 20, actual: 30.4 },
      { date: '2026-11-30', planned: 50, actual: 42.4 },
    ],
    zones: [
      { id: 'z1', code: 'Z1', name: 'Zona Norte', end: 40, planned: 50, advance: 10, situationToday: 'attention' },
      { id: 'z2', code: 'Z2', name: 'Zona Sul', end: null, planned: null, advance: null, situationToday: null },
    ],
    items: [
      { id: 'i1', zoneId: 'z1', tag: 'T-01', name: 'Galpão', end: 40, planned: 50, advance: 12, stageToday: 'Cobertura', situationToday: 'late' },
      { id: 'i2', zoneId: 'z1', tag: 'T-02', name: 'Guarita', end: 90, planned: 80, advance: 0, stageToday: null, situationToday: 'on_track' },
    ],
    milestones: [
      { name: 'Fundação', plannedDate: '2026-12-01', actualDate: '2026-12-05', forecastDate: null, state: 'done' },
      { name: 'Entrega parcial', plannedDate: '2026-11-20', actualDate: null, forecastDate: null, state: 'late' },
      { name: 'Entrega final', plannedDate: '2027-01-20', actualDate: null, forecastDate: null, state: 'planned' },
    ],
    pendings: [
      { title: 'Liberar acesso', owner: 'Prefeitura X', dueDate: '2026-11-25', note: 'Portaria', state: 'open' },
      { title: 'Aprovar projeto', owner: 'Consórcio Y', dueDate: '2026-11-10', note: '', state: 'resolved_in_period' },
    ],
    feed: [
      { endedAt: '2026-11-20T15:00:00Z', zoneId: 'z1', itemTag: 'T-01', itemName: 'Galpão', summary: 'Montagem da cobertura', clientNote: 'Tudo certo' },
      { endedAt: '2026-11-10T15:00:00Z', zoneId: 'z1', itemTag: 'T-02', itemName: 'Guarita', summary: 'Fundação concluída', clientNote: null },
    ],
    photos: [{ dataUri: 'data:image/webp;base64,AAAA', date: '2026-11-22T02:30:00Z', itemName: 'Galpão', caption: 'Vista leste' }],
    ...over,
  };
}

const idx = (h: string, s: string) => {
  const i = h.indexOf(s);
  expect(i, s).toBeGreaterThanOrEqual(0);
  return i;
};

describe('renderReportHtml', () => {
  it('traz as seções na ordem', () => {
    const h = renderReportHtml(sample());
    const order = ['Relatório de andamento', 'Resumo', 'Por zona', 'Marcos e pendências do cliente', 'O que foi feito no período', 'Itens', 'Fotos do período', 'Assinatura'];
    const pos = order.map((t) => idx(h, `>${t}<`));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(h).toContain('<html lang="pt-BR">');
    expect(h).toContain('@page { size: A4; margin: 18mm 14mm 20mm }');
  });

  it('capa com dados do projeto e emissão em Brasília', () => {
    const h = renderReportHtml(sample());
    for (const s of ['UTM Cliente Exemplo', 'P-001', 'Prefeitura X', 'Consórcio Y', 'Campinas/SP', 'novembro de 2026', 'Emitido em 14/12/2026 10:32']) expect(h).toContain(s);
    expect(h).not.toContain('Mês em andamento');
  });

  it('mês atual avisa posição até hoje e usa cabeçalhos "atuais"', () => {
    const h = renderReportHtml(sample({ period: current }));
    expect(h).toContain('Mês em andamento: posição até 14/12/2026');
    expect(h).toContain('Etapa atual');
    expect(h).toContain('>Situação<');
    expect(h).not.toContain('Etapa hoje');
  });

  it('mês fechado usa "hoje" nos cabeçalhos', () => {
    const h = renderReportHtml(sample());
    expect(h).toContain('Etapa hoje');
    expect(h).toContain('Situação hoje');
  });

  it('null vira "—" e avanço sai com sinal', () => {
    const h = renderReportHtml(sample());
    expect(h).toContain('+12 p.p.');
    expect(h).toContain('—');
    const h2 = renderReportHtml(sample({ overall: { end: null, planned: null, advance: null, forecastDelivery: null, deliveryDeviationDays: null } }));
    expect(h2).not.toContain('NaN');
    expect(h2).not.toContain('null');
    expect(h2).not.toMatch(/(<td[^>]*|class="v")>0%</);
  });

  it('situações escritas', () => {
    const h = renderReportHtml(sample());
    for (const s of ['No prazo', 'Atenção', 'Atrasado', 'Concluído em 05/12/2026', 'Previsto para 20/01/2027']) expect(h).toContain(s);
  });

  it('assinatura com e sem responsável', () => {
    const phrase = 'Documento informativo do avanço físico segundo critério técnico da fábrica; não substitui o boletim de medição do contrato.';
    const h = renderReportHtml(sample());
    for (const s of ['Maria Souza', 'Engenheira', 'CREA 123456/SP', 'Fábrica Vireo Ltda', phrase, 'Local e data:']) expect(h).toContain(s);
    const e = renderReportHtml(sample({ signer: { name: null, role: null, registry: null } }));
    for (const s of ['Nome', 'Cargo · Registro', phrase, 'Local e data:']) expect(e).toContain(s);
    expect(e).not.toContain('Maria Souza');
  });

  it('escapa HTML em todos os textos', () => {
    const evil = 'Usina <b>&"x"</b> 😀';
    const d = sample();
    d.project.name = evil;
    d.items[0]!.name = evil;
    d.feed[0]!.summary = evil;
    d.feed[0]!.clientNote = evil;
    d.photos[0]!.caption = evil;
    d.pendings[0]!.note = evil;
    const h = renderReportHtml(d);
    expect(h).toContain('Usina &lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt; 😀');
    expect(h).not.toContain('<b>');
  });

  it('seções vazias', () => {
    const h = renderReportHtml(sample({ photos: [], feed: [] }));
    expect(h).toContain('Nenhuma foto registrada no período.');
    expect(h).toContain('Nenhuma atualização registrada no período.');
  });

  it('atualizações agrupadas por zona, por data; fotos com data de Brasília', () => {
    const h = renderReportHtml(sample());
    expect(idx(h, 'Fundação concluída')).toBeLessThan(idx(h, 'Montagem da cobertura'));
    expect(h).toContain('21/11/2026'); // foto 22/11 02:30Z = 21/11 em Brasília
    expect(h).toContain('Vista leste');
  });

  it('sem itens: aviso em vez de tabela vazia', () => {
    const h = renderReportHtml(sample({ items: [] }));
    const sec = h.slice(idx(h, '<h2>Itens</h2>'), idx(h, '<h2>Fotos do período</h2>'));
    expect(sec).toContain('Nenhum item cadastrado.');
    expect(sec).not.toContain('<table');
  });

  it('curva: eixo termina na data do fim do período; legenda dentro do quadro', () => {
    const h = renderReportHtml(
      sample({
        curve: [
          { date: '2026-10-01', planned: 0, actual: 0 },
          { date: '2026-10-29', planned: 20, actual: 30 },
          { date: '2026-11-26', planned: 45, actual: 40 },
        ],
      }),
    );
    const svg = h.slice(idx(h, '<svg class="curve"'), h.indexOf('</svg>', idx(h, '<svg class="curve"')));
    expect(svg).toContain('>30/11/2026</text>');
    expect(svg).not.toContain('>26/11/2026</text>');
    expect(svg.match(/viewBox=/g)).toHaveLength(1);
    const height = Number(/viewBox="0 0 \d+ (\d+)"/.exec(svg)![1]);
    const legendY = Number(/<text x="[\d.]+" y="([\d.]+)"[^>]*>Planejado<\/text>/.exec(svg)![1]);
    const axisY = Number(/<text x="[\d.]+" y="([\d.]+)"[^>]*>30\/11\/2026<\/text>/.exec(svg)![1]);
    expect(legendY).toBeLessThanOrEqual(height);
    expect(legendY - axisY).toBeGreaterThanOrEqual(10);
  });

  it('sem URL externa', () => {
    const h = renderReportHtml(sample(), '@font-face{src:url(data:font/woff2;base64,AA)}');
    expect(h.replace(/xmlns="[^"]*"/g, '')).not.toMatch(/https?:\/\//);
  });
});

describe('reportFooterTemplate', () => {
  it('rodapé com código, período e páginas', () => {
    const f = reportFooterTemplate(sample());
    expect(f).toContain('Projeto P-001 · novembro de 2026 · página <span class="pageNumber"></span> de <span class="totalPages"></span>');
    expect(f).toContain('font-size:9.5px');
  });
});

describe('loadFontCss', () => {
  it('Inter 400/600/700 em base64, memorizado', async () => {
    const css = await loadFontCss();
    expect(css.match(/@font-face/g)).toHaveLength(3);
    for (const w of [400, 600, 700]) expect(css).toContain(`font-weight:${w}`);
    expect(css).toContain('data:font/woff2;base64,');
    expect(await loadFontCss()).toBe(css);
  });
});
