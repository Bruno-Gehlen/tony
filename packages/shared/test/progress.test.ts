import { describe, expect, it } from 'vitest';
import { demoItemCalc } from '../src/demo.js';
import { FIXTURE_PROJECT } from '../src/fixture.js';
import {
  displayPercent,
  itemDeviationDays,
  itemForecastEnd,
  itemPercent,
  itemVisualState,
  plannedPercentAt,
  summarizeProject,
  weightedAverage,
} from '../src/progress.js';

const item = (tag: string) => demoItemCalc(FIXTURE_PROJECT.items.find((i) => i.tag === tag)!);
const summary = summarizeProject({
  items: FIXTURE_PROJECT.items.map(demoItemCalc),
  zones: FIXTURE_PROJECT.zones.map((z) => ({ id: z.code })),
  finalMilestoneDate: '2027-03-19',
  contractDelivery: '2027-03-15',
  today: '2026-12-13',
});

describe('progresso', () => {
  it('% dos itens dos esboços', () => {
    expect(itemPercent(item('CT-01').stages)).toBe(74);
    expect(itemPercent(item('EC-01').stages)).toBe(62);
    expect(itemPercent(item('BR-01').stages)).toBe(34.5);
    expect(itemPercent(item('CIV-01').stages)).toBe(91);
    expect(itemPercent(item('MR-01').stages)).toBe(100);
    expect(itemPercent(item('CR-01').stages)).toBe(10);
  });
  it('zona e projeto', () => {
    const z3 = summary.zones.find((z) => z.id === 'Z3')!;
    expect(z3.percent).toBe(54.5);
    expect(displayPercent(z3.percent)).toBe('55');
    expect(displayPercent(summary.percent)).toBe('63');
  });
  it('desvio e situação', () => {
    const by = (t: string) => summary.items.find((i) => i.id === t)!;
    expect([by('CIV-01').deviationDays, by('CIV-01').situation]).toEqual([8, 'late']);
    expect([by('PR-01').deviationDays, by('PR-01').situation]).toEqual([3, 'attention']);
    expect([by('CT-01').deviationDays, by('CT-01').situation]).toEqual([5, 'attention']);
    expect([by('BR-01').deviationDays, by('BR-01').situation]).toEqual([7, 'late']);
    expect([by('MR-01').deviationDays, by('MR-01').situation]).toEqual([-1, 'on_track']);
  });
  it('entrega', () => {
    expect(summary.forecastDelivery).toBe('2027-03-19');
    expect(summary.deliveryDeviationDays).toBe(4);
    expect(summary.daysLeft).toBe(96);
  });
  it('estado visual', () => {
    expect(itemVisualState(item('MR-01').stages)).toBe('tested');
    expect(itemVisualState(item('EA-01').stages)).toBe('assembled');
    expect(itemVisualState(item('CT-01').stages)).toBe('assembling');
    expect(itemVisualState(item('SM-01').stages)).toBe('translucent');
    expect(itemVisualState(item('BR-01').stages)).toBe('outline');
  });
  it('planejado linear', () => {
    const s = [{ ...item('CT-01').stages[0]!, weight: 100, plannedStart: '2026-12-01', plannedEnd: '2026-12-11' }];
    expect(plannedPercentAt(s, '2026-11-30')).toBe(0);
    expect(plannedPercentAt(s, '2026-12-06')).toBe(50);
    expect(plannedPercentAt(s, '2026-12-20')).toBe(100);
  });
  it('estrutura incompleta nunca dá NaN', () => {
    expect(itemPercent([])).toBeNull();
    expect(weightedAverage([{ value: null, weight: 1 }, { value: 80, weight: 0 }])).toBeNull();
    expect(displayPercent(null)).toBe('—');
    const s = summarizeProject({ items: [], zones: [{ id: 'Z9' }], finalMilestoneDate: null, contractDelivery: null, today: '2026-12-13' });
    expect(s.percent).toBeNull();
    expect(s.zones[0]!.percent).toBeNull();
    expect(s.forecastDelivery).toBeNull();
  });
  describe('item atrasado sem previsão nova', () => {
    const base = item('CT-01').stages.map((st) => ({ ...st }));
    const withLast = (over: Partial<(typeof base)[number]>, percent = 50) => {
      const s = base.map((st) => ({ ...st }));
      s[s.length - 1] = { ...s[s.length - 1]!, percent, actualEnd: null, forecastEnd: null, ...over };
      return s;
    };
    const today = '2026-12-13';

    it('fim planejado já passou e não há previsão: previsão efetiva é hoje', () => {
      const s = withLast({ plannedEnd: '2026-12-10' });
      expect(itemForecastEnd(s, today)).toBe('2026-12-13');
      expect(itemDeviationDays(s, today)).toBe(3);
    });
    it('previsão informada que já passou também vira hoje', () => {
      const s = withLast({ plannedEnd: '2026-11-30', forecastEnd: '2026-12-01' });
      expect(itemForecastEnd(s, today)).toBe('2026-12-13');
      expect(itemDeviationDays(s, today)).toBe(13);
    });
    it('na fronteira: fim planejado hoje ou amanhã fica como está', () => {
      expect(itemDeviationDays(withLast({ plannedEnd: '2026-12-13' }), today)).toBe(0);
      expect(itemForecastEnd(withLast({ plannedEnd: '2026-12-14' }), today)).toBe('2026-12-14');
      expect(itemDeviationDays(withLast({ plannedEnd: '2026-12-12' }), today)).toBe(1);
    });
    it('item concluído usa a data realizada, mesmo no passado', () => {
      const s = base.map((st) => ({ ...st, percent: 100 }));
      s[s.length - 1] = { ...s[s.length - 1]!, plannedEnd: '2026-12-01', actualEnd: '2026-12-03' };
      expect(itemForecastEnd(s, today)).toBe('2026-12-03');
      expect(itemDeviationDays(s, today)).toBe(2);
    });
    it('summarizeProject usa o hoje para a situação', () => {
      const it0 = { ...item('CT-01'), stages: withLast({ plannedEnd: '2026-12-01' }) };
      const s = summarizeProject({ items: [it0], zones: [], finalMilestoneDate: null, contractDelivery: null, today });
      expect(s.items[0]!.forecastEnd).toBe('2026-12-13');
      expect([s.items[0]!.deviationDays, s.items[0]!.situation]).toEqual([12, 'late']);
    });
  });
});
