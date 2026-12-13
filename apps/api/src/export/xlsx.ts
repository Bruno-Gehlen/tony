import { SITUATION_LABEL, displayPercent, type OverviewResponse } from '@tony/shared';
import ExcelJS from 'exceljs';

const DATE_FMT = 'dd/mm/yyyy';
const DATETIME_FMT = 'dd/mm/yyyy hh:mm';

/** Data sem hora como data do Excel (meia-noite UTC, sem deslocamento de fuso). */
export function excelDate(iso: string | null): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

/** Instante como horário de parede de Brasília, para a célula mostrar o que a pessoa viu na tela. */
function excelDateTime(instant: string | null): Date | null {
  if (!instant) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const p = (t: string) => Number(parts.find((x) => x.type === t)!.value);
  return new Date(Date.UTC(p('year'), p('month') - 1, p('day'), p('hour'), p('minute')));
}

const pct = (v: number | null): number | string => (v === null ? '—' : Number(displayPercent(v)));

const MILESTONE_LABEL = { done: 'Concluído', on_track: 'No prazo', at_risk: 'Em risco' } as const;

function sheet(wb: ExcelJS.Workbook, name: string, headers: string[], widths: number[], dateCols: number[], dateTimeCols: number[] = []) {
  const ws = wb.addWorksheet(name);
  ws.addRow(headers).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (const c of dateCols) ws.getColumn(c).numFmt = DATE_FMT;
  for (const c of dateTimeCols) ws.getColumn(c).numFmt = DATETIME_FMT;
  return ws;
}

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Só dados já visíveis ao cliente: nenhuma nota, tarefa ou dado interno entra aqui. */
export async function buildProjectWorkbook(o: OverviewResponse): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const zoneName = new Map(o.zones.map((z) => [z.id, z.name]));

  const itens = sheet(
    wb,
    'Itens',
    ['Tag', 'Item', 'Zona', 'Etapa atual', 'Progresso (%)', 'Término previsto', 'Desvio (dias)', 'Situação', 'Atualizado em'],
    [12, 34, 24, 22, 14, 18, 14, 14, 20],
    [6],
    [9],
  );
  for (const it of o.items) {
    itens.addRow([
      it.tag,
      it.name,
      zoneName.get(it.zoneId) ?? '',
      it.currentStageName ?? '—',
      pct(it.percent),
      excelDate(it.forecastEnd),
      it.deviationDays,
      it.situation ? SITUATION_LABEL[it.situation] : '—',
      excelDateTime(it.updatedAt),
    ]);
  }

  const etapas = sheet(
    wb,
    'Etapas',
    ['Tag', 'Item', 'Etapa', 'Peso', 'Progresso (%)', 'Início planejado', 'Fim planejado', 'Previsão', 'Início real', 'Fim real'],
    [12, 34, 22, 8, 14, 18, 16, 14, 14, 14],
    [6, 7, 8, 9, 10],
  );
  for (const it of o.items) {
    for (const s of it.stages) {
      etapas.addRow([
        it.tag,
        it.name,
        s.name,
        s.weight,
        pct(s.percent),
        excelDate(s.plannedStart),
        excelDate(s.plannedEnd),
        excelDate(s.forecastEnd),
        excelDate(s.actualStart),
        excelDate(s.actualEnd),
      ]);
    }
  }

  const marcos = sheet(wb, 'Marcos', ['Marco', 'Data planejada', 'Previsão', 'Data realizada', 'Situação', 'Observação'], [34, 16, 14, 16, 14, 40], [2, 3, 4]);
  for (const m of o.milestones) {
    marcos.addRow([m.name, excelDate(m.plannedDate), excelDate(m.forecastDate), excelDate(m.actualDate), MILESTONE_LABEL[m.status], m.note]);
  }

  return toBuffer(wb);
}
