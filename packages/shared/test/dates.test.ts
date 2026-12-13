import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatBR, parseDateLoose, todayInSaoPaulo } from '../src/dates.js';

describe('datas', () => {
  it('hoje é o dia de Brasília, não o de UTC', () => {
    expect(todayInSaoPaulo(new Date('2026-12-14T01:30:00Z'))).toBe('2026-12-13');
    expect(todayInSaoPaulo(new Date('2026-12-14T03:00:00Z'))).toBe('2026-12-14');
  });
  it('diferença e soma de dias', () => {
    expect(daysBetween('2026-12-20', '2026-12-28')).toBe(8);
    expect(addDays('2027-03-15', 4)).toBe('2027-03-19');
    expect(daysBetween('2026-12-13', '2027-03-19')).toBe(96);
  });
  it('formatos', () => {
    expect(formatBR('2027-01-05')).toBe('05/01/2027');
    expect(parseDateLoose('05/01/2027')).toBe('2027-01-05');
    expect(parseDateLoose(46392)).toBe('2027-01-05'); // serial do Excel
    expect(parseDateLoose('31/02/2027')).toBeNull();
  });
});
