import { describe, expect, it } from 'vitest';
import type { PlanningItem, PlanningResponse } from '@tony/shared';
import { fillZone, isDirty, toPut, validateDraft, type Draft } from './planning-model';

const names = ['Projeto', 'Fabricação', 'Transporte', 'Montagem em campo', 'Testes'];
const weights = [10, 35, 5, 40, 10];

function item(id: string, tag: string, zoneCode: string): PlanningItem {
  return {
    itemId: id,
    tag,
    name: tag,
    zoneCode,
    weight: 1,
    stages: names.map((name, position) => ({
      stageId: `${id}-s${position}`,
      name,
      position,
      weight: weights[position]!,
      plannedStart: '2026-10-01',
      plannedEnd: '2026-10-30',
    })),
  };
}

const original: PlanningResponse = {
  contractDelivery: '2027-03-15',
  items: [item('a', 'CT-01', 'Z3'), item('b', 'CT-02', 'Z3'), item('c', 'CT-03', 'Z3'), item('d', 'ES-01', 'Z4')],
};
const draft = (): Draft => structuredClone(original);

describe('validateDraft', () => {
  it('acusa soma ≠ 100 com a tag', () => {
    const d = draft();
    d.items[0]!.stages[1]!.weight = 30;
    expect(validateDraft(d).map((p) => p.message)).toEqual(['CT-01: os pesos das etapas somam 95, precisam somar 100.']);
  });

  it('acusa início depois do fim', () => {
    const d = draft();
    d.items[1]!.stages[2]!.plannedStart = '2026-11-01';
    d.items[1]!.stages[2]!.plannedEnd = '2026-10-01';
    expect(validateDraft(d)).toEqual([
      { itemId: 'b', tag: 'CT-02', message: 'CT-02 · Transporte: o início é depois do fim.' },
    ]);
  });

  it('acusa data fora de 2000–2100', () => {
    const d = draft();
    d.items[0]!.stages[0]!.plannedStart = '1999-01-01';
    expect(validateDraft(d)[0]!.message).toBe('CT-01 · Projeto: use uma data entre 2000 e 2100.');
  });

  it('sem problemas devolve lista vazia', () => {
    expect(validateDraft(draft())).toEqual([]);
  });
});

describe('fillZone', () => {
  it('same aplica a mesma janela a todos os itens da zona e não mexe nas outras zonas', () => {
    const r = fillZone(draft(), 'Z3', 1, '2027-01-01', '2027-01-30', 'same') as Draft;
    for (const i of r.items.slice(0, 3)) {
      expect(i.stages[1]).toMatchObject({ plannedStart: '2027-01-01', plannedEnd: '2027-01-30' });
      expect(i.stages[0]!.plannedStart).toBe('2026-10-01');
    }
    expect(r.items[3]).toEqual(original.items[3]);
  });

  it('sequence divide 2027-01-01..2027-01-30 em 3 itens: 01–10, 11–20, 21–30', () => {
    const r = fillZone(draft(), 'Z3', 1, '2027-01-01', '2027-01-30', 'sequence') as Draft;
    expect(r.items.slice(0, 3).map((i) => [i.stages[1]!.plannedStart, i.stages[1]!.plannedEnd])).toEqual([
      ['2027-01-01', '2027-01-10'],
      ['2027-01-11', '2027-01-20'],
      ['2027-01-21', '2027-01-30'],
    ]);
  });

  it('sequence com divisão desigual termina exatamente no fim', () => {
    const r = fillZone(draft(), 'Z3', 0, '2027-01-01', '2027-01-10', 'sequence') as Draft;
    const w = r.items.slice(0, 3).map((i) => [i.stages[0]!.plannedStart, i.stages[0]!.plannedEnd]);
    expect(w).toEqual([
      ['2027-01-01', '2027-01-04'],
      ['2027-01-05', '2027-01-07'],
      ['2027-01-08', '2027-01-10'],
    ]);
  });

  it('sequence com mais itens que dias devolve erro', () => {
    expect(fillZone(draft(), 'Z3', 1, '2027-01-01', '2027-01-02', 'sequence')).toEqual({
      error: 'A janela tem 2 dias para 3 itens.',
    });
  });
});

describe('toPut / isDirty', () => {
  it('manda só itens alterados', () => {
    const d = draft();
    expect(isDirty(original, d)).toBe(false);
    expect(toPut(original, d)).toEqual({ items: [] });
    d.items[1]!.stages[0]!.plannedEnd = '2026-10-20';
    d.contractDelivery = '2027-04-01';
    const put = toPut(original, d);
    expect(put.contractDelivery).toBe('2027-04-01');
    expect(put.items.map((i) => i.itemId)).toEqual(['b']);
    expect(put.items[0]!.stages).toHaveLength(5);
    expect(isDirty(original, d)).toBe(true);
  });
});
