import { describe, expect, it } from 'vitest';
import { DEMO_PROJECT } from '@tony/shared';
import { CONTEXT_TAG_PREFIX, DEMO_PLANT, DEMO_SITE, box, nodeBounds } from '../src/index.js';

const tracked = DEMO_PLANT.filter((n) => !n.tag.startsWith(CONTEXT_TAG_PREFIX));
const context = DEMO_PLANT.filter((n) => n.tag.startsWith(CONTEXT_TAG_PREFIX));

describe('DEMO_PLANT', () => {
  it('tem exatamente um nó por item da demonstração, com a mesma tag e zona', () => {
    expect(tracked.map((n) => n.tag)).toEqual(DEMO_PROJECT.items.map((i) => i.tag));
    expect(tracked.map((n) => n.zoneCode)).toEqual(DEMO_PROJECT.items.map((i) => i.zone));
    expect(tracked.map((n) => n.name)).toEqual(DEMO_PROJECT.items.map((i) => i.name));
  });

  it('as peças de ambientação vêm depois dos itens e nenhuma tem tag de item', () => {
    expect(context.length).toBeGreaterThan(0);
    expect(DEMO_PLANT.slice(tracked.length)).toEqual(context);
    const itemTags = new Set(DEMO_PROJECT.items.map((i) => i.tag));
    for (const n of context) expect(itemTags.has(n.tag), n.tag).toBe(false);
    expect(new Set(DEMO_PLANT.map((n) => n.tag)).size).toBe(DEMO_PLANT.length);
  });

  it('só o galpão tem prioridade baixa de clique', () => {
    expect(DEMO_PLANT.filter((n) => n.lowPick).map((n) => n.tag)).toEqual(['CIV-01']);
  });

  it('toda peça fica dentro do galpão e acima do chão', () => {
    for (const n of DEMO_PLANT) {
      const { min, max } = nodeBounds(n);
      expect(min.x, n.tag).toBeGreaterThanOrEqual(DEMO_SITE.x0);
      expect(max.x, n.tag).toBeLessThanOrEqual(DEMO_SITE.x1);
      expect(min.z, n.tag).toBeGreaterThanOrEqual(DEMO_SITE.z0);
      expect(max.z, n.tag).toBeLessThanOrEqual(DEMO_SITE.z1);
      expect(min.y, n.tag).toBeGreaterThanOrEqual(0);
      expect(max.y, n.tag).toBeLessThanOrEqual(DEMO_SITE.ridge);
    }
  });

  it('toda face tem uma cor de projeto em hexadecimal', () => {
    for (const n of DEMO_PLANT) {
      expect(n.faceColors).toHaveLength(n.faces.length);
      for (const c of n.faceColors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(n.lineColors).toHaveLength(n.lines.length);
      for (const c of n.lineColors) expect(c).toMatch(/^(#[0-9a-f]{6})?$/);
    }
  });

  it('guarda-corpos e escadas da plataforma de catação saem amarelos', () => {
    const ct = DEMO_PLANT.find((n) => n.tag === 'CT-01')!;
    expect(ct.lineColors.filter((c) => c === '#efcd27').length).toBeGreaterThan(100);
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
