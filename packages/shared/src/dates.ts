export type IsoDate = string;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function toUtc(d: IsoDate): number {
  const m = ISO_RE.exec(d);
  if (!m) throw new Error(`Data inválida: ${d}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtc(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Dia corrente em America/Sao_Paulo (nunca o de UTC). */
export function todayInSaoPaulo(now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** `to − from`, em dias inteiros. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return fromUtc(toUtc(d) + n * DAY_MS);
}

export function maxDate(...ds: (IsoDate | null)[]): IsoDate | null {
  let best: IsoDate | null = null;
  for (const d of ds) if (d !== null && (best === null || d > best)) best = d;
  return best;
}

export function minDate(...ds: (IsoDate | null)[]): IsoDate | null {
  let best: IsoDate | null = null;
  for (const d of ds) if (d !== null && (best === null || d < best)) best = d;
  return best;
}

export function formatBR(d: IsoDate): string {
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}

function build(y: number, m: number, d: number): IsoDate | null {
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return fromUtc(ms);
}

/** Aceita dd/mm/aaaa, YYYY-MM-DD, Date e número serial do Excel. */
export function parseDateLoose(s: string | number | Date): IsoDate | null {
  if (s instanceof Date) return Number.isNaN(s.getTime()) ? null : fromUtc(s.getTime());
  if (typeof s === 'number') {
    if (!Number.isFinite(s)) return null;
    return fromUtc(Date.UTC(1899, 11, 30) + Math.floor(s) * DAY_MS);
  }
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return build(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}
