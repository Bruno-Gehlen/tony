import { describe, expect, it } from 'vitest';
import type { OverviewItem, OverviewResponse } from '@tony/shared';
import { buildGantt } from './gantt-model';

type Zone = OverviewResponse['zones'][number];
type Milestone = OverviewResponse['milestones'][number];

const zone = (id: string, position: number): Zone => ({
  id, code: `Z${position + 1}`, name: `Setor ${position + 1}`, position, percent: null, plannedPercent: null, itemCount: 0,
});

const stage = (position: number, name: string, percent: number, plannedStart: string, plannedEnd: string, extra: Partial<OverviewItem['stages'][number]> = {}) => ({
  id: `st-${position}-${Math.random()}`, name, position, weight: 25, percent, plannedStart, plannedEnd,
  forecastEnd: null, actualStart: null, actualEnd: null, isField: position > 0, visual: 'outline' as const, ...extra,
});

function item(id: string, zoneId: string, stages: OverviewItem['stages'], weight = 1): OverviewItem {
  return {
    id, zoneId, tag: id, name: id, kind: 'equipment', weight, position: 0, updatedAt: null, currentStageName: null,
    percent: null, plannedPercent: null, currentStage: null, visual: 'outline', forecastEnd: null, deviationDays: null,
    situation: null, stages,
  };
}

const ms = (name: string, plannedDate: string, extra: Partial<Milestone> = {}): Milestone => ({
  id: name, name, plannedDate, forecastDate: null, actualDate: null, note: '', position: 0, status: 'on_track', ...extra,
});

const TODAY = '2026-12-18';
const Z = [zone('z1', 0), zone('z2', 1)];

describe('buildGantt', () => {
  it('uma linha por etapa, na ordem, com os setores dentro e o % ponderado pelo peso dos itens', () => {
    const items = [
      item('a', 'z1', [stage(0, 'Fabricação', 100, '2026-07-01', '2027-03-30'), stage(1, 'Montagem', 0, '2027-02-10', '2027-04-30')], 1),
      item('b', 'z2', [stage(0, 'Fabricação', 40, '2026-07-01', '2027-03-30'), stage(1, 'Montagem', 0, '2027-02-10', '2027-04-30')], 3),
    ];
    const g = buildGantt(items, Z, [], TODAY);
    expect(g.groups.map((x) => x.label)).toEqual(['Fabricação', 'Montagem']);
    const fab = g.groups[0]!;
    expect(fab.percent).toBeCloseTo(55); // (100·1 + 40·3) / 4
    expect(fab.count).toBe(2);
    expect([fab.start, fab.end]).toEqual(['2026-07-01', '2027-03-30']);
    expect(fab.rows.map((r) => [r.label, r.percent, r.zoneId])).toEqual([
      ['Z1 · Setor 1', 100, 'z1'],
      ['Z2 · Setor 2', 40, 'z2'],
    ]);
  });

  it('setor sem item na etapa não aparece; régua vai do mês do primeiro início de etapa ao fim do último mês', () => {
    const items = [item('a', 'z2', [stage(0, 'Fabricação', 10, '2026-07-15', '2027-03-30')])];
    const g = buildGantt(items, Z, [ms('Projeto', '2025-09-10', { status: 'done', actualDate: '2025-09-10' }), ms('Entrega', '2027-05-30')], TODAY);
    expect(g.groups[0]!.rows.map((r) => r.zoneId)).toEqual(['z2']);
    // O marco de 2025 não estica a régua; o de maio/27 estica o fim.
    expect(g.range).toEqual({ start: '2026-07-01', end: '2027-05-31' });
    expect(g.milestones[0]).toEqual({ key: 'Projeto', label: 'Projeto', date: '2025-09-10', done: true, atRisk: false });
  });

  it('etapa aberta que passou do prazo sem previsão fica com fim previsto hoje e atrasada', () => {
    const items = [item('a', 'z1', [stage(0, 'Fabricação', 60, '2026-07-01', '2026-11-30')])];
    const fab = buildGantt(items, Z, [], TODAY).groups[0]!;
    expect(fab.forecastEnd).toBe(TODAY);
    expect(fab.deviationDays).toBe(18);
    expect(fab.situation).toBe('late');
  });

  it('previsão do item além do planejado vira atraso; etapa concluída usa o término real', () => {
    const late = [item('a', 'z1', [stage(0, 'Montagem', 20, '2027-02-10', '2027-04-30', { forecastEnd: '2027-05-03' })])];
    expect(buildGantt(late, Z, [], TODAY).groups[0]).toMatchObject({ forecastEnd: '2027-05-03', deviationDays: 3, situation: 'attention' });
    const done = [item('a', 'z1', [stage(0, 'Fabricação', 100, '2026-07-01', '2027-03-30', { actualEnd: '2026-12-01' })])];
    expect(buildGantt(done, Z, [], TODAY).groups[0]).toMatchObject({ forecastEnd: '2026-12-01', situation: 'on_track' });
  });

  it('sem itens nem marcos: nada a desenhar', () => {
    expect(buildGantt([], Z, [], TODAY)).toEqual({ groups: [], milestones: [], range: null });
  });
});
