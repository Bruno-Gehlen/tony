import {
  addDays,
  daysBetween,
  maxDate,
  minDate,
  plannedPercentAt,
  summarizeProject,
  weightedAverage,
  type CurveResponse,
  type IsoDate,
  type ProjectCalcInput,
  type ProjectSummary,
} from '@tony/shared';
import { and, asc, eq } from 'drizzle-orm';
import { progressSnapshots } from '../db/schema.js';
import { loadProjectCalc, type DbOrTx } from './project-data.js';

export const CURVE_STEP_DAYS = 7;
/** Teto de pontos da grade (proteção contra datas muito distantes); a grade alarga o passo, em semanas. */
export const MAX_CURVE_POINTS = 1000;

export interface ProjectSnapshot {
  date: IsoDate;
  actual: number | null;
}

/** Snapshots de escopo projeto, de qualquer origem, em ordem de data. */
export async function loadProjectSnapshots(db: DbOrTx, projectId: string): Promise<ProjectSnapshot[]> {
  return db
    .select({ date: progressSnapshots.date, actual: progressSnapshots.actual })
    .from(progressSnapshots)
    .where(and(eq(progressSnapshots.projectId, projectId), eq(progressSnapshots.scope, 'project')))
    .orderBy(asc(progressSnapshots.date));
}

/**
 * Pontos da curva S: grade de 7 em 7 dias (mais hoje e as datas extras pedidas);
 * previsto pelo cálculo, realizado pelos snapshots.
 */
export function curvePoints(
  input: ProjectCalcInput,
  summary: ProjectSummary,
  snapshots: ProjectSnapshot[],
  contractDate: IsoDate,
  extraDates: IsoDate[] = [],
): CurveResponse['points'] {
  const { items, today } = input;
  const stages = items.flatMap((i) => i.stages);
  const start = minDate(...stages.map((s) => s.plannedStart)) ?? contractDate;
  const end = maxDate(start, ...stages.map((s) => s.plannedEnd), summary.forecastDelivery);

  const span = end === null ? 0 : Math.max(0, daysBetween(start, end));
  const step = CURVE_STEP_DAYS * Math.max(1, Math.ceil(span / (CURVE_STEP_DAYS * (MAX_CURVE_POINTS - 1))));
  const dates: IsoDate[] = [];
  for (let d = start; end !== null && d <= end && dates.length < MAX_CURVE_POINTS; d = addDays(d, step)) dates.push(d);
  for (const d of [today, ...extraDates]) if (!dates.includes(d)) dates.push(d);
  dates.sort();

  return dates.map((date) => {
    const planned = weightedAverage(items.map((it) => ({ value: plannedPercentAt(it.stages, date), weight: it.weight })));
    let actual: number | null = null;
    if (date === today) actual = summary.percent;
    else if (date < today) {
      for (const s of snapshots) {
        if (s.date > date) break;
        actual = s.actual;
      }
    }
    return { date, planned, actual };
  });
}

export async function buildCurve(db: DbOrTx, projectId: string, today: IsoDate): Promise<CurveResponse> {
  const { input, rows } = await loadProjectCalc(db, projectId, today);
  const summary = summarizeProject(input);
  const points = curvePoints(input, summary, await loadProjectSnapshots(db, projectId), rows.project.contractDate);
  return { points, today, contractDelivery: rows.project.contractDelivery };
}
