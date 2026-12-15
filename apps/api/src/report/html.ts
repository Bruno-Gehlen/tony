import { displayPercent, formatBR, SITUATION_LABEL, todayInSaoPaulo, type CurvePoint, type IsoDate, type Situation } from '@tony/shared';
import { VIREO_SYMBOL_SVG, VIREO_WORDMARK_SVG } from './assets.js';
import type { PeriodPct, ReportData } from './data.js';

const GREEN = '#144F32';
const DASH = '—';
export const REPORT_DISCLAIMER =
  'Documento informativo do avanço físico segundo critério técnico da fábrica; não substitui o boletim de medição do contrato.';

/** Texto → HTML seguro (nunca interpreta marcação de nomes, legendas ou notas). */
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const pct = (v: number | null): string => (v === null ? DASH : `${displayPercent(v)}%`);
const pp = (v: number | null): string => {
  if (v === null) return DASH;
  const r = Math.round(v);
  return `${r > 0 ? '+' : ''}${r} p.p.`;
};
const dateBR = (iso: string): string => formatBR(todayInSaoPaulo(new Date(iso)));
const sit = (s: Situation | null): string => (s === null ? DASH : SITUATION_LABEL[s]);

function issuedLabel(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${formatBR(todayInSaoPaulo(d))} ${p.hour}:${p.minute}`;
}

const CSS = `
@page { size: A4; margin: 18mm 14mm 20mm }
* { box-sizing: border-box }
html { font-family: 'Inter', sans-serif; font-size: 10pt; color: #1b1f1d; -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { margin: 0; line-height: 1.4 }
h1 { font-size: 26pt; color: ${GREEN}; margin: 0 0 6mm }
h2 { font-size: 14pt; color: ${GREEN}; margin: 8mm 0 3mm; padding-bottom: 1mm; border-bottom: 1.5px solid ${GREEN}; break-after: avoid }
h3 { font-size: 10.5pt; color: ${GREEN}; margin: 4mm 0 1.5mm; break-after: avoid }
p { margin: 0 0 2mm }
.cover { break-after: page; min-height: 255mm; display: flex; flex-direction: column }
.cover .logo { width: 62mm; margin-bottom: 40mm }
.cover .logo svg { width: 100%; height: auto }
.cover .meta { font-size: 12pt; margin: 0 0 2mm }
.cover .meta strong { color: ${GREEN} }
.notice { margin-top: 8mm; padding: 3mm 4mm; border-left: 3px solid #9ACD32; background: #f3f8ea }
.muted { color: #5a625e }
.kpis { display: flex; gap: 4mm; margin-bottom: 4mm }
.kpi { flex: 1; border: 1px solid #cfd6d2; border-radius: 2mm; padding: 3mm }
.kpi .v { font-size: 20pt; font-weight: 700; color: ${GREEN} }
.kpi .l { font-size: 8.5pt; color: #5a625e }
table { width: 100%; border-collapse: collapse; margin-bottom: 3mm }
thead { display: table-header-group }
tr { break-inside: avoid }
th { text-align: left; font-size: 8.5pt; color: #fff; background: ${GREEN}; padding: 1.5mm 2mm }
td { padding: 1.5mm 2mm; border-bottom: 1px solid #dfe4e1; vertical-align: top }
td.n, th.n { text-align: right; white-space: nowrap }
.feed { margin: 0 0 2.5mm; break-inside: avoid }
.feed .h { font-weight: 600 }
.feed .note { color: #3a423e; font-style: italic }
.photos { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm }
figure { margin: 0; break-inside: avoid }
figure img { width: 100%; height: 62mm; object-fit: cover; display: block; border-radius: 1.5mm }
figcaption { font-size: 8.5pt; margin-top: 1mm }
.sig { break-before: page; padding-top: 30mm }
.sig .line { border-top: 1px solid #1b1f1d; width: 95mm; margin-top: 22mm }
.sig .row { display: flex; justify-content: space-between; width: 150mm; margin-top: 10mm }
.sig .disc { margin-top: 20mm; font-weight: 600; color: ${GREEN} }
svg.curve { width: 100%; height: auto }
`;

function table(headers: { t: string; n?: boolean }[], rows: string[][]): string {
  const head = headers.map((h) => `<th${h.n ? ' class="n"' : ''}>${esc(h.t)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((c, i) => `<td${headers[i]?.n ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Curva planejado × realizado em SVG inline; faixa do período destacada. */
function curveSvg(points: CurvePoint[], start: IsoDate | null, end: IsoDate): string {
  const W = 640;
  const H = 220;
  const L = 36;
  const R = 10;
  const T = 10;
  const B = 24;
  /** Faixa abaixo do gráfico só para a legenda, longe dos rótulos de data do eixo. */
  const LEGEND = 16;
  const t = (d: IsoDate) => Date.parse(`${d}T00:00:00Z`);
  if (points.length === 0) return '';
  const t0 = t(points[0]!.date);
  const t1 = Math.max(t(end), t(points.at(-1)!.date), t0 + 86400000);
  const x = (d: IsoDate) => L + ((t(d) - t0) / (t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - Math.min(100, Math.max(0, v)) / 100) * (H - T - B);
  const path = (key: 'planned' | 'actual') => {
    let d = '';
    let pen = false;
    for (const p of points) {
      const v = p[key];
      if (v === null) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(v).toFixed(1)} `;
      pen = true;
    }
    return d.trim();
  };
  const bandX0 = start === null ? L : Math.max(L, x(start));
  const bandX1 = Math.min(W - R, x(end));
  const grid = [0, 25, 50, 75, 100]
    .map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#dfe4e1" stroke-width="0.6"/><text x="${L - 4}" y="${y(v) + 3}" font-size="8" text-anchor="end" fill="#5a625e">${v}%</text>`)
    .join('');
  const label = (d: IsoDate, anchor: string) => `<text x="${x(d).toFixed(1)}" y="${H - 8}" font-size="8" text-anchor="${anchor}" fill="#5a625e">${formatBR(d)}</text>`;
  const planned = path('planned');
  const actual = path('actual');
  return `<svg class="curve" viewBox="0 0 ${W} ${H + LEGEND}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Curva de avanço planejado e realizado">
<rect x="${bandX0.toFixed(1)}" y="${T}" width="${Math.max(0, bandX1 - bandX0).toFixed(1)}" height="${H - T - B}" fill="#e3f2c4"/>
${grid}
${planned ? `<path d="${planned}" fill="none" stroke="#8a918d" stroke-width="1.6" stroke-dasharray="5 3"/>` : ''}
${actual ? `<path d="${actual}" fill="none" stroke="${GREEN}" stroke-width="2.2"/>` : ''}
${label(points[0]!.date, 'start')}${label(end, 'end')}
<line x1="${L}" x2="${L + 18}" y1="${H + 7}" y2="${H + 7}" stroke="#8a918d" stroke-width="1.6" stroke-dasharray="5 3"/><text x="${L + 22}" y="${H + 10}" font-size="8" fill="#1b1f1d">Planejado</text>
<line x1="${L + 80}" x2="${L + 98}" y1="${H + 7}" y2="${H + 7}" stroke="${GREEN}" stroke-width="2.2"/><text x="${L + 102}" y="${H + 10}" font-size="8" fill="#1b1f1d">Realizado</text>
</svg>`;
}

function deliveryText(o: ReportData['overall'], contract: IsoDate): string {
  if (o.forecastDelivery === null) return `Previsão de entrega: ${DASH} · Contrato: ${formatBR(contract)}`;
  const n = o.deliveryDeviationDays;
  const diff =
    n === null || n === 0 ? 'no prazo do contrato' : n > 0 ? `${n} dia${n === 1 ? '' : 's'} após o contrato` : `${-n} dia${n === -1 ? '' : 's'} antes do contrato`;
  return `Previsão de entrega: ${formatBR(o.forecastDelivery)} (${diff}) · Contrato: ${formatBR(contract)}`;
}

function milestoneStatus(m: ReportData['milestones'][number]): string {
  if (m.state === 'done') return `Concluído em ${m.actualDate ? formatBR(m.actualDate) : DASH}`;
  if (m.state === 'late') return 'Atrasado';
  return `Previsto para ${formatBR(m.forecastDate ?? m.plannedDate)}`;
}

export function renderReportHtml(data: ReportData, fontCss = ''): string {
  const { project: p, period, overall } = data;
  const isClosed = period.kind === 'month' && period.closed;
  const stageH = isClosed ? 'Etapa hoje' : 'Etapa atual';
  const sitH = isClosed ? 'Situação hoje' : 'Situação';
  const zoneName = new Map(data.zones.map((z) => [z.id, z.name]));
  const advH = 'Avanço no período';

  const cover = `<section class="cover">
<div class="logo">${VIREO_WORDMARK_SVG}</div>
<h1>Relatório de andamento</h1>
<p class="meta"><strong>${esc(p.name)}</strong> · ${esc(p.code)}</p>
<p class="meta">${esc(p.clientNames.join(', ') || DASH)}</p>
<p class="meta">${esc(p.city)}/${esc(p.state)}</p>
<p class="meta">Período: ${esc(period.label)}</p>
<p class="meta muted">Emitido em ${issuedLabel(data.issuedAt)}</p>
${period.kind === 'month' && !period.closed ? `<p class="notice">Mês em andamento: posição até ${formatBR(period.end)}</p>` : ''}
</section>`;

  const summary = `<h2>Resumo</h2>
<div class="kpis">
<div class="kpi"><div class="v">${pct(overall.end)}</div><div class="l">Realizado no fim do período</div></div>
<div class="kpi"><div class="v">${pct(overall.planned)}</div><div class="l">Planejado no fim do período</div></div>
<div class="kpi"><div class="v">${pp(overall.advance)}</div><div class="l">Avanço no período</div></div>
</div>
<p>${esc(deliveryText(overall, p.contractDelivery))}</p>
${curveSvg(data.curve, period.start, period.end)}`;

  const zones = `<h2>Por zona</h2>${table(
    [{ t: 'Zona' }, { t: 'No fim do período', n: true }, { t: 'Planejado', n: true }, { t: advH, n: true }, { t: sitH }],
    data.zones.map((z) => [esc(z.name), pct(z.end), pct(z.planned), pp(z.advance), sit(z.situationToday)]),
  )}`;

  const milestones = data.milestones.length
    ? table(
        [{ t: 'Marco' }, { t: 'Data prevista' }, { t: 'Situação' }],
        data.milestones.map((m) => [esc(m.name), formatBR(m.plannedDate), milestoneStatus(m)]),
      )
    : '<p class="muted">Nenhum marco cadastrado.</p>';
  const pendings = data.pendings.length
    ? table(
        [{ t: 'Pendência do cliente' }, { t: 'Responsável' }, { t: 'Prazo' }, { t: 'Situação' }],
        data.pendings.map((x) => [
          esc(x.title) + (x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''),
          esc(x.owner),
          formatBR(x.dueDate),
          x.state === 'open' ? 'Aberta' : 'Resolvida no período',
        ]),
      )
    : '<p class="muted">Nenhuma pendência do cliente.</p>';
  const ms = `<h2>Marcos e pendências do cliente</h2>${milestones}${pendings}`;

  let feedHtml: string;
  if (data.feed.length === 0) feedHtml = '<p class="muted">Nenhuma atualização registrada no período.</p>';
  else {
    const groups = new Map<string, ReportData['feed']>();
    for (const f of [...data.feed].sort((a, b) => a.endedAt.localeCompare(b.endedAt))) {
      groups.set(f.zoneId, [...(groups.get(f.zoneId) ?? []), f]);
    }
    const order = [...data.zones.map((z) => z.id), ...[...groups.keys()].filter((k) => !zoneName.has(k))];
    feedHtml = order
      .filter((id) => groups.has(id))
      .map(
        (id) =>
          `<h3>${esc(zoneName.get(id) ?? DASH)}</h3>` +
          groups
            .get(id)!
            .map(
              (f) =>
                `<div class="feed"><div class="h">${dateBR(f.endedAt)} · ${esc(f.itemTag)} ${esc(f.itemName)}</div><div>${esc(f.summary)}</div>${f.clientNote ? `<div class="note">${esc(f.clientNote)}</div>` : ''}</div>`,
            )
            .join(''),
      )
      .join('');
  }
  const feed = `<h2>O que foi feito no período</h2>${feedHtml}`;

  const itemsSec = `<h2>Itens</h2>${
    data.items.length === 0
      ? '<p class="muted">Nenhum item cadastrado.</p>'
      : table(
          [{ t: 'Zona' }, { t: 'Item' }, { t: stageH }, { t: 'No fim do período', n: true }, { t: advH, n: true }, { t: sitH }],
          data.items.map((i) => [
            esc(zoneName.get(i.zoneId) ?? DASH),
            `${esc(i.tag)} ${esc(i.name)}`,
            i.stageToday === null ? DASH : esc(i.stageToday),
            pct(i.end),
            pp(i.advance),
            sit(i.situationToday),
          ]),
        )
  }`;

  const photosSec = `<h2>Fotos do período</h2>${
    data.photos.length === 0
      ? '<p class="muted">Nenhuma foto registrada no período.</p>'
      : `<div class="photos">${data.photos
          .map(
            (f) =>
              `<figure><img src="${esc(f.dataUri)}" alt="">` +
              `<figcaption>${dateBR(f.date)}${f.itemName ? ` · ${esc(f.itemName)}` : ''}${f.caption ? `<br>${esc(f.caption)}` : ''}</figcaption></figure>`,
          )
          .join('')}</div>`
  }`;

  const s = data.signer;
  const sig = `<section class="sig"><h2>Assinatura</h2>
<div class="line"></div>
<div><strong>${s.name ? esc(s.name) : 'Nome'}</strong></div>
<div>${s.role || s.registry ? esc([s.role, s.registry].filter(Boolean).join(' · ')) : 'Cargo · Registro'}</div>
<div class="row"><span>${data.factoryName ? esc(data.factoryName) : ''}</span><span>Local e data: ____________</span></div>
<p class="disc">${esc(REPORT_DISCLAIMER)}</p>
<div class="logo" style="width:14mm;margin-top:16mm">${VIREO_SYMBOL_SVG}</div>
</section>`;

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de andamento · ${esc(p.code)}</title>
<style>${fontCss}
${CSS}</style></head><body>
${cover}
${summary}
${zones}
${ms}
${feed}
${itemsSec}
${photosSec}
${sig}
</body></html>`;
}

/** Rodapé para `page.pdf({ footerTemplate })`; o Chromium preenche os números de página. */
export function reportFooterTemplate(data: ReportData): string {
  return `<div style="width:100%;font-family:Inter,sans-serif;font-size:9.5px;color:#5a625e;text-align:center;padding:0 14mm">Projeto ${esc(data.project.code)} · ${esc(data.period.label)} · página <span class="pageNumber"></span> de <span class="totalPages"></span></div>`;
}
