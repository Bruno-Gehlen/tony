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
  it('datas fora de 2000–2100 são recusadas na leitura solta', () => {
    expect(parseDateLoose('31/12/1999')).toBeNull();
    expect(parseDateLoose('2101-01-01')).toBeNull();
    expect(parseDateLoose('01/01/2000')).toBe('2000-01-01');
    expect(parseDateLoose('2100-12-31')).toBe('2100-12-31');
    expect(parseDateLoose(1e7)).toBeNull(); // serial enorme vira ano > 2100
    expect(parseDateLoose(1e12)).toBeNull(); // antes estourava RangeError
    expect(parseDateLoose(-1e6)).toBeNull();
    expect(parseDateLoose(new Date(Date.UTC(3000, 0, 1)))).toBeNull();
  });
  it('soma de dias além do ano 9999 falha em vez de gerar texto inválido', () => {
    expect(() => addDays('9999-12-31', 1)).toThrow();
    expect(() => addDays('2026-01-01', Number.NaN)).toThrow();
  });
});
