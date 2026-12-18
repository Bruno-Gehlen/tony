import {
  addDays,
  daysBetween,
  maxDate,
  minDate,
  situationOf,
  type IsoDate,
  type OverviewItem,
  type OverviewResponse,
  type Situation,
} from '@tony/shared';

type Zone = OverviewResponse['zones'][number];
type Milestone = OverviewResponse['milestones'][number];

/** Uma linha com barra: a etapa inteira (grupo) ou a etapa num setor. */
export interface GanttRow {
  key: string;
  label: string;
  /** % ponderado pelo peso dos itens; null sem itens. */
  percent: number | null;
  /** Planejado: começo e fim da barra clara. */
  start: IsoDate | null;
  end: IsoDate | null;
  /** Fim previsto (ou realizado, se concluída); passa de `end` quando atrasa. */
  forecastEnd: IsoDate | null;
  situation: Situation | null;
  deviationDays: number | null;
  /** Quantos itens têm a etapa. */
  count: number;
  /** Só nas linhas de setor. */
  zoneId?: string;
}

export interface GanttGroup extends GanttRow {
  rows: GanttRow[];
}

export interface GanttMilestone {
  key: string;
  label: string;
  date: IsoDate;
  done: boolean;
  atRisk: boolean;
}

export interface Gantt {
  groups: GanttGroup[];
  milestones: GanttMilestone[];
  /**
   * Do dia 1 do mês do primeiro início de etapa ao último dia do último mês com alguma data. Marcos de
   * antes disso (ex.: projeto concluído um ano antes) não esticam a régua: a tela os mostra na borda.
   */
  range: { start: IsoDate; end: IsoDate } | null;
}

type StageOf = { item: OverviewItem; stage: OverviewItem['stages'][number] };

/** Junta as etapas de vários itens numa linha: % pelo peso, datas extremas e o fim previsto mais tardio. */
function rowOf(key: string, label: string, entries: StageOf[], today: IsoDate): GanttRow {
  const totalWeight = entries.reduce((a, e) => a + e.item.weight, 0);
  const percent =
    entries.length === 0 || totalWeight <= 0
      ? null
      : entries.reduce((a, e) => a + e.stage.percent * e.item.weight, 0) / totalWeight;
  const start = minDate(...entries.map((e) => e.stage.plannedStart));
  const end = maxDate(...entries.map((e) => e.stage.plannedEnd));
  const done = entries.length > 0 && entries.every((e) => e.stage.percent >= 100);
  let forecastEnd: IsoDate | null;
  if (done) {
    forecastEnd = maxDate(...entries.map((e) => e.stage.actualEnd ?? e.stage.plannedEnd));
  } else {
    // Etapa aberta: previsão de cada item, ou o planejado; passou do prazo sem previsão, no mínimo hoje.
    const open = entries.filter((e) => e.stage.percent < 100);
    forecastEnd = maxDate(...open.map((e) => e.stage.forecastEnd ?? e.stage.plannedEnd));
    if (forecastEnd !== null && forecastEnd < today) forecastEnd = today;
  }
  // Dias além do planejado (negativo: adiantada).
  const deviationDays = end && forecastEnd ? daysBetween(end, forecastEnd) : null;
  return {
    key,
    label,
    percent,
    start,
    end,
    forecastEnd,
    situation: situationOf(deviationDays),
    deviationDays,
    count: entries.length,
  };
}

/** Nome mais comum da etapa nessa posição (os itens seguem o mesmo modelo, mas um pode ter sido renomeado). */
function stageName(entries: StageOf[]): string {
  const count = new Map<string, number>();
  for (const e of entries) count.set(e.stage.name, (count.get(e.stage.name) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]![0];
}

const firstOfMonth = (d: IsoDate): IsoDate => `${d.slice(0, 7)}-01`;
function lastOfMonth(d: IsoDate): IsoDate {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return addDays(next, -1);
}

/**
 * Cronograma do projeto: uma linha por etapa (na ordem das etapas), com um setor por linha dentro dela,
 * e os marcos do contrato.
 */
export function buildGantt(items: OverviewItem[], zones: Zone[], milestones: Milestone[], today: IsoDate): Gantt {
  const sortedZones = [...zones].sort((a, b) => a.position - b.position);
  const byPosition = new Map<number, StageOf[]>();
  for (const item of items) {
    for (const stage of item.stages) {
      const list = byPosition.get(stage.position) ?? [];
      list.push({ item, stage });
      byPosition.set(stage.position, list);
    }
  }
  const groups: GanttGroup[] = [...byPosition.keys()]
    .sort((a, b) => a - b)
    .map((pos) => {
      const entries = byPosition.get(pos)!;
      const rows = sortedZones
        .map((z) => {
          const mine = entries.filter((e) => e.item.zoneId === z.id);
          return mine.length ? { ...rowOf(`s${pos}-${z.id}`, `${z.code} · ${z.name}`, mine, today), zoneId: z.id } : null;
        })
        .filter((r): r is GanttRow & { zoneId: string } => r !== null);
      return { ...rowOf(`s${pos}`, stageName(entries), entries, today), rows };
    });

  const ms: GanttMilestone[] = [...milestones]
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      key: m.id,
      label: m.name,
      date: m.actualDate ?? m.forecastDate ?? m.plannedDate,
      done: m.status === 'done',
      atRisk: m.status === 'at_risk',
    }));

  const stageDates = groups.flatMap((g) => [g.start, g.end, g.forecastEnd]).filter((d): d is IsoDate => d !== null);
  const all = [...stageDates, ...ms.map((m) => m.date)];
  const earliest = (ds: IsoDate[]) => ds.reduce((a, b) => (b < a ? b : a));
  const latest = (ds: IsoDate[]) => ds.reduce((a, b) => (b > a ? b : a));
  const range = all.length
    ? { start: firstOfMonth(earliest(stageDates.length ? stageDates : all)), end: lastOfMonth(latest(all)) }
    : null;
  return { groups, milestones: ms, range };
}
