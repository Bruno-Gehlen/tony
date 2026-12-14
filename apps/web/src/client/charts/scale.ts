import { daysBetween, type IsoDate } from '@tony/shared';

/** Escala linear. Domínio degenerado (ou não finito) → sempre o meio do intervalo, nunca `NaN`. */
export function linearScale(domain: [number, number], range: [number, number]): (v: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d0 === d1 || !Number.isFinite(d0) || !Number.isFinite(d1)) {
    const mid = (r0 + r1) / 2;
    return () => mid;
  }
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

/** Escala de datas pelos dias corridos desde `start`. */
export function timeScale(start: IsoDate, end: IsoDate, range: [number, number]): (d: IsoDate) => number {
  const s = linearScale([0, daysBetween(start, end)], range);
  return (d) => s(daysBetween(start, d));
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Um tick por mês de `start` a `end`: o primeiro no próprio `start`, os outros no dia 1.
 * Rótulos `jun`, `jul`…; janeiro leva o ano (`jan/27`).
 */
export function monthTicks(start: IsoDate, end: IsoDate): { date: IsoDate; label: string }[] {
  const ticks: { date: IsoDate; label: string }[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7)) - 1;
  for (;;) {
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    if (first > end) break;
    ticks.push({
      date: first < start ? start : first,
      label: m === 0 ? `jan/${String(y).slice(2)}` : MONTHS[m]!,
    });
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  return ticks;
}
