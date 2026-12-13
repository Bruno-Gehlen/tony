import { daysBetween, displayPercent, formatBR, todayInSaoPaulo } from '@tony/shared';

/** Percentual para exibição: `displayPercent` + "%"; `null` → "—". */
export function fmtPct(v: number | null): string {
  return v === null ? '—' : `${displayPercent(v)}%`;
}

export function fmtDeviation(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return '0 d';
  return days > 0 ? `+${days} d` : `−${Math.abs(days)} d`;
}

export function fmtRelative(iso: string, now: Date): string {
  const then = new Date(iso);
  const mins = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `há ${mins} min`;
  const thenDay = todayInSaoPaulo(then);
  const diffDays = daysBetween(thenDay, todayInSaoPaulo(now));
  if (diffDays <= 0) return `há ${Math.floor(mins / 60)} h`;
  if (diffDays === 1) return 'ontem';
  return formatBR(thenDay);
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${nf.format(n / (1024 * 1024))} MB`;
}
