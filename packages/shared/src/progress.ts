import { daysBetween, maxDate, type IsoDate } from './dates.js';
import { ATTENTION_MAX_DAYS, type ItemKind, type Situation, type VisualState } from './constants.js';

export interface StageCalc {
  /** nome da etapa (usado pelo funil por etapa) */
  name?: string;
  weight: number;
  percent: number;
  plannedStart: IsoDate | null;
  plannedEnd: IsoDate | null;
  forecastEnd: IsoDate | null;
  actualStart: IsoDate | null;
  actualEnd: IsoDate | null;
  visual: Exclude<VisualState, 'tested'>;
  isField: boolean;
}

export interface ItemCalc {
  id: string;
  zoneId: string;
  kind: ItemKind;
  weight: number;
  stages: StageCalc[];
}

export function weightedAverage(parts: { value: number | null; weight: number }[]): number | null {
  let sum = 0;
  let total = 0;
  for (const p of parts) {
    if (p.value === null || p.weight === 0) continue;
    sum += p.value * p.weight;
    total += p.weight;
  }
  return total === 0 ? null : sum / total;
}

export function itemPercent(stages: StageCalc[]): number | null {
  return weightedAverage(stages.map((s) => ({ value: s.percent, weight: s.weight })));
}

function stagePlannedPercent(s: StageCalc, date: IsoDate): number {
  if (!s.plannedStart || !s.plannedEnd) return 0;
  if (date < s.plannedStart) return 0;
  if (date >= s.plannedEnd) return 100;
  const span = daysBetween(s.plannedStart, s.plannedEnd);
  return (daysBetween(s.plannedStart, date) / span) * 100;
}

export function plannedPercentAt(stages: StageCalc[], date: IsoDate): number | null {
  return weightedAverage(stages.map((s) => ({ value: stagePlannedPercent(s, date), weight: s.weight })));
}

export function currentStageIndex(stages: StageCalc[]): number | null {
  const i = stages.findIndex((s) => s.percent < 100);
  return i === -1 ? null : i;
}

export function itemVisualState(stages: StageCalc[]): VisualState {
  const i = currentStageIndex(stages);
  if (i === null) return 'tested';
  return stages[i]!.visual;
}

/**
 * Previsão de término do item. Item ainda não concluído não pode terminar no passado:
 * a previsão efetiva é `max(realizado ?? previsto ?? planejado, hoje)`.
 */
export function itemForecastEnd(stages: StageCalc[], today: IsoDate): IsoDate | null {
  const last = stages[stages.length - 1];
  if (!last) return null;
  const base = last.actualEnd ?? last.forecastEnd ?? last.plannedEnd;
  if (base === null || currentStageIndex(stages) === null) return base;
  return maxDate(base, today);
}

export function itemDeviationDays(stages: StageCalc[], today: IsoDate): number | null {
  const last = stages[stages.length - 1];
  const forecast = itemForecastEnd(stages, today);
  if (!last || !last.plannedEnd || !forecast) return null;
  return daysBetween(last.plannedEnd, forecast);
}

export function situationOf(days: number | null): Situation | null {
  if (days === null) return null;
  if (days <= 0) return 'on_track';
  if (days <= ATTENTION_MAX_DAYS) return 'attention';
  return 'late';
}

export function displayPercent(v: number | null): string {
  return v === null ? '—' : String(Math.round(v));
}

export interface ItemSummary {
  id: string;
  percent: number | null;
  plannedPercent: number | null;
  currentStage: number | null;
  visual: VisualState;
  forecastEnd: IsoDate | null;
  deviationDays: number | null;
  situation: Situation | null;
}

export interface ZoneSummary {
  id: string;
  percent: number | null;
  plannedPercent: number | null;
  itemCount: number;
}

export interface ProjectSummary {
  percent: number | null;
  plannedPercent: number | null;
  items: ItemSummary[];
  zones: ZoneSummary[];
  forecastDelivery: IsoDate | null;
  deliveryDeviationDays: number | null;
  daysLeft: number | null;
}

export function summarizeProject(input: {
  items: ItemCalc[];
  zones: { id: string }[];
  finalMilestoneDate: IsoDate | null;
  contractDelivery: IsoDate | null;
  today: IsoDate;
}): ProjectSummary {
  const { items, zones, finalMilestoneDate, contractDelivery, today } = input;
  const rows = items.map((it) => {
    const deviationDays = itemDeviationDays(it.stages, today);
    const summary: ItemSummary = {
      id: it.id,
      percent: itemPercent(it.stages),
      plannedPercent: plannedPercentAt(it.stages, today),
      currentStage: currentStageIndex(it.stages),
      visual: itemVisualState(it.stages),
      forecastEnd: itemForecastEnd(it.stages, today),
      deviationDays,
      situation: situationOf(deviationDays),
    };
    return { it, summary };
  });

  const average = (subset: typeof rows, key: 'percent' | 'plannedPercent') =>
    weightedAverage(subset.map((r) => ({ value: r.summary[key], weight: r.it.weight })));

  const zoneSummaries: ZoneSummary[] = zones.map((z) => {
    const inZone = rows.filter((r) => r.it.zoneId === z.id);
    return {
      id: z.id,
      percent: average(inZone, 'percent'),
      plannedPercent: average(inZone, 'plannedPercent'),
      itemCount: inZone.length,
    };
  });

  const forecastDelivery = maxDate(...rows.map((r) => r.summary.forecastEnd), finalMilestoneDate);
  return {
    percent: average(rows, 'percent'),
    plannedPercent: average(rows, 'plannedPercent'),
    items: rows.map((r) => r.summary),
    zones: zoneSummaries,
    forecastDelivery,
    deliveryDeviationDays:
      forecastDelivery && contractDelivery ? daysBetween(contractDelivery, forecastDelivery) : null,
    daysLeft: forecastDelivery ? daysBetween(today, forecastDelivery) : null,
  };
}

export type ProjectCalcInput = Parameters<typeof summarizeProject>[0];
