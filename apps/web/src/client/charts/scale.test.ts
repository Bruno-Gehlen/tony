import { describe, expect, it } from 'vitest';
import { linearScale, monthTicks, timeScale } from './scale';

describe('escalas', () => {
  it('monthTicks de 2026-06-02 a 2027-03-15 começa em jun e marca jan/27', () => {
    const ticks = monthTicks('2026-06-02', '2027-03-15');
    expect(ticks.map((t) => t.label)).toEqual(['jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez', 'jan/27', 'fev', 'mar']);
    // O primeiro mês começa no início do intervalo; os outros, no dia 1.
    expect(ticks[0]!.date).toBe('2026-06-02');
    expect(ticks[7]!.date).toBe('2027-01-01');
    expect(ticks.at(-1)!.date).toBe('2027-03-01');
  });

  it('linearScale com domínio degenerado [5,5] devolve o meio do intervalo, nunca NaN', () => {
    const s = linearScale([5, 5], [0, 100]);
    expect(s(5)).toBe(50);
    expect(s(7)).toBe(50);
    const t = linearScale([0, 100], [10, 110]);
    expect(t(0)).toBe(10);
    expect(t(50)).toBe(60);
    expect(t(100)).toBe(110);
  });

  it('timeScale leva datas a posições pelos dias corridos', () => {
    const x = timeScale('2026-06-01', '2026-06-11', [0, 100]);
    expect(x('2026-06-01')).toBe(0);
    expect(x('2026-06-06')).toBe(50);
    expect(x('2026-06-11')).toBe(100);
    expect(timeScale('2026-06-01', '2026-06-01', [0, 100])('2026-06-01')).toBe(50);
  });
});
