import {
  daysBetween,
  itemForecastEnd,
  maxDate,
  minDate,
  situationOf,
  weightedAverage,
  type IsoDate,
  type ItemCalc,
  type OverviewResponse,
  type ProjectSummary,
} from '@tony/shared';
import type { clientPendings, milestones } from '../db/schema.js';

type Kpis = OverviewResponse['kpis'];
type MilestoneRow = typeof milestones.$inferSelect;
type PendingRow = typeof clientPendings.$inferSelect;

export const FUNNEL_DONE_LABEL = 'Concluído';
const DUE_SOON_DAYS = 7;
const SPARK_POINTS = 12;

export function milestoneStatus(
  m: Pick<MilestoneRow, 'plannedDate' | 'forecastDate' | 'actualDate'>,
  today: IsoDate,
): 'done' | 'on_track' | 'at_risk' {
  if (m.actualDate) return 'done';
  const expected = m.forecastDate ?? m.plannedDate;
  // previsão depois do planejado, ou data esperada já vencida sem realização
  if (expected > m.plannedDate || expected < today) return 'at_risk';
  return 'on_track';
}

export function pendingFlags(p: Pick<PendingRow, 'status' | 'dueDate'>, today: IsoDate): { dueSoon: boolean; overdue: boolean } {
  if (p.status !== 'open') return { dueSoon: false, overdue: false };
  const days = daysBetween(today, p.dueDate);
  return { dueSoon: days >= 0 && days <= DUE_SOON_DAYS, overdue: days < 0 };
}

/**
 * Uma barra por etapa das peças de equipamento do projeto (nomes distintos, na ordem da posição da etapa;
 * empate: ordem de aparição), mais "Concluído" (etapa atual nula). Sem equipamento, nenhuma barra.
 */
export function stageFunnel(items: ItemCalc[], summary: ProjectSummary): OverviewResponse['stageFunnel'] {
  const equipment = items.filter((it) => it.kind === 'equipment');
  if (equipment.length === 0) return [];
  const seen: { name: string; position: number; order: number }[] = [];
  for (const it of equipment) {
    it.stages.forEach((st, position) => {
      const name = st.name;
      if (name && !seen.some((s) => s.name === name)) seen.push({ name, position, order: seen.length });
    });
  }
  seen.sort((a, b) => a.position - b.position || a.order - b.order);
  const bars = [...seen.map((s) => s.name), FUNNEL_DONE_LABEL].map((label) => ({ label, count: 0, itemIds: [] as string[] }));
  for (const it of equipment) {
    const current = summary.items.find((s) => s.id === it.id)?.currentStage ?? null;
    const name = current === null ? FUNNEL_DONE_LABEL : it.stages[current]?.name;
    const bar = bars.find((b) => b.label === name);
    if (!bar) continue;
    bar.count += 1;
    bar.itemIds.push(it.id);
  }
  return bars;
}

/** Cronograma de campo por zona com itens. */
export function fieldSchedule(items: ItemCalc[], zoneIds: string[], today: IsoDate): OverviewResponse['fieldSchedule'] {
  const rows: OverviewResponse['fieldSchedule'] = [];
  for (const zoneId of zoneIds) {
    const inZone = items.filter((i) => i.zoneId === zoneId);
    if (!inZone.length) continue;
    const field = inZone.flatMap((i) => i.stages.filter((s) => s.isField));
    const plannedStart = minDate(...field.map((s) => s.plannedStart));
    const plannedEnd = maxDate(...inZone.map((i) => i.stages.at(-1)?.plannedEnd ?? null));
    const actualStart = minDate(...field.map((s) => s.actualStart));
    const forecastEnd = maxDate(...inZone.map((i) => itemForecastEnd(i.stages, today)));
    const deviationDays = plannedEnd && forecastEnd ? daysBetween(plannedEnd, forecastEnd) : null;
    rows.push({ zoneId, plannedStart, plannedEnd, actualStart, forecastEnd, deviationDays, situation: situationOf(deviationDays) });
  }
  return rows;
}

export function computeKpis(input: {
  items: ItemCalc[];
  summary: ProjectSummary;
  contractDelivery: IsoDate;
  /** valores `actual` da curva até hoje, em ordem de data */
  actualSeries: (number | null)[];
  civilOpenTasks: string[];
  pendings: Pick<PendingRow, 'status' | 'dueDate'>[];
  today: IsoDate;
}): Kpis {
  const { items, summary, today } = input;
  const summaryOf = (id: string) => summary.items.find((s) => s.id === id)!;

  const equipment = items.filter((i) => i.kind === 'equipment').map((i) => summaryOf(i.id));
  const civil = items.filter((i) => i.kind === 'civil');
  const open = input.pendings.filter((p) => p.status === 'open');

  return {
    progress: {
      percent: summary.percent,
      plannedPercent: summary.plannedPercent,
      deltaPp: summary.percent !== null && summary.plannedPercent !== null ? summary.percent - summary.plannedPercent : null,
      spark: input.actualSeries.filter((v): v is number => v !== null).slice(-SPARK_POINTS),
    },
    delivery: {
      forecast: summary.forecastDelivery,
      contract: input.contractDelivery,
      deviationDays: summary.deliveryDeviationDays,
      daysLeft: summary.daysLeft,
    },
    equipment: {
      assembled: equipment.filter((s) => s.visual === 'assembled' || s.visual === 'tested').length,
      total: equipment.length,
      assembling: equipment.filter((s) => s.visual === 'assembling').length,
      inTransit: equipment.filter((s) => s.visual === 'translucent').length,
    },
    civil: {
      percent: weightedAverage(civil.map((i) => ({ value: summaryOf(i.id).percent, weight: i.weight }))),
      remaining: input.civilOpenTasks,
    },
    pendings: {
      open: open.length,
      dueIn7Days: open.filter((p) => pendingFlags(p, today).dueSoon).length,
    },
  };
}
