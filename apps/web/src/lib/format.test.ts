import { describe, expect, it } from 'vitest';
import { fmtBytes, fmtDeviation, fmtPct, fmtPp, fmtRelative } from './format';

describe('format', () => {
  it('fmtDeviation', () => {
    expect([null, 0, 8, -3].map(fmtDeviation)).toEqual(['—', '0 d', '+8 d', '−3 d']);
  });

  it('fmtRelative usa o dia de Brasília', () => {
    const now = new Date('2026-12-14T01:30:00Z'); // 13/12 22:30 em Brasília
    expect(fmtRelative('2026-12-14T01:29:40Z', now)).toBe('agora');
    expect(fmtRelative('2026-12-14T01:25:00Z', now)).toBe('há 5 min');
    expect(fmtRelative('2026-12-13T12:00:00Z', now)).toBe('há 13 h');
    expect(fmtRelative('2026-12-13T02:00:00Z', now)).toBe('ontem');
    expect(fmtRelative('2026-12-11T15:00:00Z', now)).toBe('11/12/2026');
  });

  it('fmtPct arredonda e põe %, null vira —', () => {
    expect([null, 0, 54.5, 74, 100].map(fmtPct)).toEqual(['—', '0%', '55%', '74%', '100%']);
  });

  it('fmtPp mostra o sinal, arredonda e null vira —', () => {
    expect([null, 0, 0.4, -4, 2, -3.6].map(fmtPp)).toEqual(['—', '0 p.p.', '0 p.p.', '−4 p.p.', '+2 p.p.', '−4 p.p.']);
  });

  it('fmtBytes', () => {
    expect(fmtBytes(860_000)).toBe('840 KB');
    expect(fmtBytes(19_293_798)).toBe('18,4 MB');
  });
});
