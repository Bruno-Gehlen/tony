import { demoItemCalc } from '@tony/shared';
import { FIXTURE_PROJECT } from '@tony/shared/fixture';
import { describe, expect, it } from 'vitest';
import { summarizeProject, type ItemCalc, type StageCalc } from '@tony/shared';
import { fieldSchedule, stageFunnel } from '../src/services/kpis.js';

describe('cronograma de campo', () => {
  it('zona com item não concluído e fim vencido usa hoje como previsão', () => {
    const it0 = demoItemCalc(FIXTURE_PROJECT.items.find((i) => i.tag === 'CT-01')!);
    const stages = it0.stages.map((s) => ({ ...s }));
    stages[stages.length - 1] = { ...stages[stages.length - 1]!, plannedEnd: '2026-12-01', forecastEnd: null, actualEnd: null };
    const [row] = fieldSchedule([{ ...it0, stages }], [it0.zoneId], '2026-12-13');
    expect(row).toMatchObject({ plannedEnd: '2026-12-01', forecastEnd: '2026-12-13', deviationDays: 12, situation: 'late' });
  });
});

const NAMES_4 = ['Fabricação', 'Transporte e mobilização', 'Montagem e instalação', 'Comissionamento e entrega'];

function item4(id: string, percents: number[]): ItemCalc {
  const stages: StageCalc[] = NAMES_4.map((name, i) => ({
    name,
    weight: [50, 5, 35, 10][i]!,
    percent: percents[i]!,
    plannedStart: '2026-07-01',
    plannedEnd: '2027-03-30',
    forecastEnd: null,
    actualStart: null,
    actualEnd: null,
    visual: 'outline',
    isField: i >= 2,
  }));
  return { id, zoneId: 'z', kind: 'equipment', weight: 1, stages };
}

function funnelOf(items: ItemCalc[]) {
  const summary = summarizeProject({ items, zones: [{ id: 'z' }], finalMilestoneDate: null, contractDelivery: null, today: '2026-12-13' });
  return stageFunnel(items, summary).map((b) => [b.label, b.count]);
}

describe('funil por etapa', () => {
  it('usa as etapas das próprias peças (modelo de 4 etapas)', () => {
    expect(funnelOf([item4('A', [50, 0, 0, 0]), item4('B', [100, 100, 40, 0])])).toEqual([
      ['Fabricação', 1],
      ['Transporte e mobilização', 0],
      ['Montagem e instalação', 1],
      ['Comissionamento e entrega', 0],
      ['Concluído', 0],
    ]);
  });

  it('peças da usina de teste mantêm as 5 etapas antigas', () => {
    const items = FIXTURE_PROJECT.items.map(demoItemCalc);
    const labels = funnelOf(items).map(([l]) => l);
    expect(labels).toEqual(['Projeto', 'Fabricação', 'Transporte', 'Montagem em campo', 'Testes', 'Concluído']);
  });

  it('sem peça de equipamento não há barras (o painel mostra o estado vazio)', () => {
    expect(funnelOf([])).toEqual([]);
  });

  it('projeto misto (5 etapas antigas + 4 novas) mantém as barras de cada modelo, Concluído por último', () => {
    const old5 = FIXTURE_PROJECT.items.filter((i) => i.tag === 'CT-01').map(demoItemCalc);
    const labels = funnelOf([...old5, item4('N', [100, 0, 0, 0])]).map(([l]) => l);
    expect(labels.at(-1)).toBe('Concluído');
    expect(labels).toContain('Transporte e mobilização');
    expect(labels).toContain('Montagem em campo');
    expect(new Set(labels).size).toBe(labels.length);
  });
});
