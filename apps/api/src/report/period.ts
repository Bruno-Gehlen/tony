import { addDays, formatBR, type IsoDate } from '@tony/shared';
import { httpError } from '../errors.js';

export type ReportPeriod =
  | { kind: 'month'; month: string; start: IsoDate; end: IsoDate; closed: boolean; label: string }
  | { kind: 'inicio'; start: null; end: IsoDate; closed: false; label: string };

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

const monthOf = (d: IsoDate): string => d.slice(0, 7);

/** Último dia do mês AAAA-MM. */
function lastDayOf(month: string): IsoDate {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, '0')}`;
}

function nextMonth(month: string): string {
  return monthOf(addDays(lastDayOf(month), 1));
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} de ${y}`;
}

/**
 * Meses disponíveis: do mais tardio entre o mês do contrato e o do 1º snapshot até o mês atual; mais recente
 * primeiro. Nunca vazio: se o início cai depois do mês atual (contrato futuro), só o mês atual.
 */
export function reportMonths(contractDate: IsoDate, firstSnapshot: IsoDate | null, today: IsoDate): string[] {
  let first = monthOf(contractDate);
  if (firstSnapshot && monthOf(firstSnapshot) > first) first = monthOf(firstSnapshot);
  const current = monthOf(today);
  if (first > current) return [current];
  const out: string[] = [];
  for (let m = first; m <= current; m = nextMonth(m)) out.push(m);
  return out.reverse();
}

/** Último mês fechado; se só existe o mês atual, ele. */
export function defaultPeriod(months: string[], today: IsoDate): string {
  const current = monthOf(today);
  return months.find((m) => m !== current) ?? months[0] ?? current;
}

export function parsePeriod(raw: string, today: IsoDate, firstMonth: string): ReportPeriod {
  if (raw === 'inicio') {
    return { kind: 'inicio', start: null, end: today, closed: false, label: `desde o início até ${formatBR(today)}` };
  }
  const current = monthOf(today);
  if (!MONTH_RE.test(raw) || raw < firstMonth || raw > current) throw httpError(400, 'invalid_period', 'Período inválido.');
  const closed = raw < current;
  return {
    kind: 'month',
    month: raw,
    start: `${raw}-01`,
    end: closed ? lastDayOf(raw) : today,
    closed,
    label: monthLabel(raw),
  };
}

export function periodFileTag(p: ReportPeriod): string {
  return p.kind === 'month' ? p.month : `inicio-ate-${p.end}`;
}
