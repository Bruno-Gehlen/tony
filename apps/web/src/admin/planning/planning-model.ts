import { addDays, daysBetween, isYearInRange, type IsoDate, type PlanningItem, type PlanningPut, type PlanningResponse } from '@tony/shared';

export type Draft = { contractDelivery: IsoDate; items: PlanningItem[] };

export interface DraftProblem {
  itemId: string;
  tag: string;
  message: string;
}

const outOfRange = (d: string) => !isYearInRange(Number(d.slice(0, 4)));

export function validateDraft(d: Draft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  for (const item of d.items) {
    const sum = item.stages.reduce((s, st) => s + st.weight, 0);
    if (sum !== 100) {
      problems.push({
        itemId: item.itemId,
        tag: item.tag,
        message: `${item.tag}: os pesos das etapas somam ${sum}, precisam somar 100.`,
      });
    }
    for (const st of item.stages) {
      const where = `${item.tag} · ${st.name}`;
      const { plannedStart: start, plannedEnd: end } = st;
      if ((start && outOfRange(start)) || (end && outOfRange(end))) {
        problems.push({ itemId: item.itemId, tag: item.tag, message: `${where}: use uma data entre 2000 e 2100.` });
      } else if (start && end && start > end) {
        problems.push({ itemId: item.itemId, tag: item.tag, message: `${where}: o início é depois do fim.` });
      }
    }
  }
  return problems;
}

/** Preenche a etapa de posição `stagePosition` dos itens da zona. */
export function fillZone(
  d: Draft,
  zoneCode: string,
  stagePosition: number,
  start: IsoDate,
  end: IsoDate,
  mode: 'same' | 'sequence',
): Draft | { error: string } {
  const targets = d.items.filter(
    (i) => i.zoneCode === zoneCode && i.stages.some((s) => s.position === stagePosition),
  );
  const windows = new Map<string, { start: IsoDate; end: IsoDate }>();

  if (mode === 'same') {
    for (const i of targets) windows.set(i.itemId, { start, end });
  } else if (targets.length > 0) {
    const total = daysBetween(start, end) + 1;
    const n = targets.length;
    if (n > total) return { error: `A janela tem ${total} dias para ${n} itens.` };
    const base = Math.floor(total / n);
    const extra = total % n;
    let cursor = start;
    targets.forEach((i, idx) => {
      const len = base + (idx < extra ? 1 : 0);
      const partEnd = idx === n - 1 ? end : addDays(cursor, len - 1);
      windows.set(i.itemId, { start: cursor, end: partEnd });
      cursor = addDays(partEnd, 1);
    });
  }

  return {
    ...d,
    items: d.items.map((i) => {
      const w = windows.get(i.itemId);
      if (!w) return i;
      return {
        ...i,
        stages: i.stages.map((s) =>
          s.position === stagePosition ? { ...s, plannedStart: w.start, plannedEnd: w.end } : s,
        ),
      };
    }),
  };
}

function itemChanged(a: PlanningItem, b: PlanningItem): boolean {
  if (a.weight !== b.weight) return true;
  return b.stages.some((s) => {
    const o = a.stages.find((x) => x.stageId === s.stageId);
    return !o || o.weight !== s.weight || o.plannedStart !== s.plannedStart || o.plannedEnd !== s.plannedEnd;
  });
}

export function toPut(original: PlanningResponse, d: Draft): PlanningPut {
  const byId = new Map(original.items.map((i) => [i.itemId, i]));
  const items = d.items
    .filter((i) => {
      const o = byId.get(i.itemId);
      return o ? itemChanged(o, i) : false;
    })
    .map((i) => ({
      itemId: i.itemId,
      weight: i.weight,
      stages: i.stages.map((s) => ({
        stageId: s.stageId,
        weight: s.weight,
        plannedStart: s.plannedStart,
        plannedEnd: s.plannedEnd,
      })),
    }));
  const put: PlanningPut = { items };
  if (d.contractDelivery !== original.contractDelivery) put.contractDelivery = d.contractDelivery;
  return put;
}

export function isDirty(original: PlanningResponse, d: Draft): boolean {
  const put = toPut(original, d);
  return put.items.length > 0 || put.contractDelivery !== undefined;
}

export interface Block {
  signature: string;
  stageNames: string[];
  items: PlanningItem[];
}

/** Itens com os mesmos nomes de etapa, na mesma ordem, formam um bloco (equipamento × civil). */
export function groupBlocks(items: PlanningItem[]): Block[] {
  const blocks = new Map<string, Block>();
  for (const i of items) {
    const names = [...i.stages].sort((a, b) => a.position - b.position).map((s) => s.name);
    const signature = names.join('\u0000');
    const b = blocks.get(signature) ?? { signature, stageNames: names, items: [] };
    b.items.push(i);
    blocks.set(signature, b);
  }
  return [...blocks.values()];
}
