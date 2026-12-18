import { describe, expect, it } from 'vitest';
import { ZONE_PALETTE, visualParams } from './holo-visual';
import { zoneColor } from './zone-colors';

const calm = { hovered: false, dimmed: false };

describe('visualParams', () => {
  it('status/tested acende; status/assembling é âmbar #e3b33a e pulsa; zona usa a cor pelo índice', () => {
    expect(visualParams('tested', 'status', 0, calm)).toEqual({ color: '#c8e54a', fill: 0.75, edge: 1, dashed: false, pulse: false, glow: true, project: false });
    expect(visualParams('outline', 'status', 0, calm)).toEqual({ color: '#96a89e', fill: 0, edge: 0.55, dashed: true, pulse: false, glow: false, project: false });
    expect(visualParams('context', 'status', 0, calm)).toEqual({ color: '#68806f', fill: 0.04, edge: 0.35, dashed: false, pulse: false, glow: false, project: false });
    const a = visualParams('assembling', 'status', 0, calm);
    expect(a).toMatchObject({ color: '#e3b33a', pulse: true, fill: 0.22, edge: 0.95 });
    expect(visualParams('outline', 'status', 0, calm).color).toBe('#96a89e');
    expect(visualParams('translucent', 'status', 0, calm).color).toBe('#5aa8e8');
    expect(visualParams('assembled', 'status', 0, calm).color).toBe('#4fb36d');
    expect(visualParams('tested', 'status', 0, calm).color).toBe('#c8e54a');
    expect(visualParams('context', 'status', 0, calm).color).toBe('#68806f');
    expect(visualParams('assembled', 'zona', 2, calm).color).toBe('#9d84ea');
    expect(visualParams('assembled', 'zona', 9, calm).color).toBe(ZONE_PALETTE[0]);
    expect(visualParams('context', 'zona', 2, calm).color).toBe('#68806f');
  });
  it('as 9 zonas da Orizon têm cores distintas, no modo Zona e na legenda', () => {
    const viaVisual = Array.from({ length: 9 }, (_, i) => visualParams('assembled', 'zona', i, calm).color);
    const viaLegend = Array.from({ length: 9 }, (_, i) => zoneColor(i));
    expect(new Set(viaVisual).size).toBe(9);
    expect(viaLegend).toEqual(viaVisual);
    expect(ZONE_PALETTE.length).toBeGreaterThanOrEqual(9);
  });
  it('hovered soma 0.15 ao fill e põe edge em 1, limitado a 1', () => {
    const h = visualParams('translucent', 'status', 0, { hovered: true, dimmed: false });
    expect(h.fill).toBeCloseTo(0.25);
    expect(h.edge).toBe(1);
    expect(visualParams('tested', 'status', 0, { hovered: true, dimmed: false }).fill).toBe(0.9);
  });
  it('projeto: cores do projeto a 55% (ambientação 42%), sem tracejado, pulso nem brilho, em qualquer etapa', () => {
    for (const v of ['outline', 'assembling', 'tested'] as const) {
      expect(visualParams(v, 'projeto', 0, calm)).toMatchObject({ fill: 0.55, dashed: false, pulse: false, glow: false, project: true });
    }
    expect(visualParams('context', 'projeto', 0, calm)).toMatchObject({ fill: 0.42, project: true });
    expect(visualParams('assembled', 'projeto', 0, { hovered: true, dimmed: false }).fill).toBeCloseTo(0.7);
    expect(visualParams('assembled', 'projeto', 0, { hovered: false, dimmed: true }).fill).toBeCloseTo(0.1375);
  });
  it('dimmed reduz fill e edge a 25%', () => {
    const d = visualParams('assembled', 'status', 0, { hovered: false, dimmed: true });
    expect(d.fill).toBeCloseTo(0.1375);
    expect(d.edge).toBeCloseTo(0.25);
  });
});
