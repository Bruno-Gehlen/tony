import { describe, expect, it } from 'vitest';
import { DEMO_PROJECT } from '@tony/shared';
import { DEMO_PLANT, box, nodeBounds } from '../src/index.js';

describe('DEMO_PLANT', () => {
  it('tem exatamente um nó por item da demonstração, com a mesma tag e zona', () => {
    expect(DEMO_PLANT.map((n) => n.tag)).toEqual(DEMO_PROJECT.items.map((i) => i.tag));
    expect(DEMO_PLANT.map((n) => n.zoneCode)).toEqual(DEMO_PROJECT.items.map((i) => i.zone));
    expect(DEMO_PLANT.map((n) => n.name)).toEqual(DEMO_PROJECT.items.map((i) => i.name));
  });

  it('só o galpão tem prioridade baixa de clique', () => {
    expect(DEMO_PLANT.filter((n) => n.lowPick).map((n) => n.tag)).toEqual(['CIV-01']);
  });

  it('toda peça fica dentro do galpão e acima do chão', () => {
    for (const n of DEMO_PLANT) {
      const { min, max } = nodeBounds(n);
      expect(min.x, n.tag).toBeGreaterThanOrEqual(0);
      expect(max.x, n.tag).toBeLessThanOrEqual(44);
      expect(min.z, n.tag).toBeGreaterThanOrEqual(0);
      expect(max.z, n.tag).toBeLessThanOrEqual(20);
      expect(min.y, n.tag).toBeGreaterThanOrEqual(0);
      expect(max.y, n.tag).toBeLessThanOrEqual(11.5);
    }
  });

  it('nenhuma coordenada é NaN e toda face tem ao menos 3 vértices', () => {
    for (const n of DEMO_PLANT) {
      expect(n.faces.length + n.lines.length, n.tag).toBeGreaterThan(0);
      for (const f of n.faces) {
        expect(f.length, n.tag).toBeGreaterThanOrEqual(3);
        for (const p of f) expect([p.x, p.y, p.z].every(Number.isFinite), n.tag).toBe(true);
      }
      for (const [a, b] of n.lines) {
        expect([a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite), n.tag).toBe(true);
      }
    }
  });

  it('box gera 6 faces de 4 vértices', () => {
    const faces = box(0, 0, 0, 1, 2, 3);
    expect(faces).toHaveLength(6);
    for (const f of faces) expect(f).toHaveLength(4);
  });
});
