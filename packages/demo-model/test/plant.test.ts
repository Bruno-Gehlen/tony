import { describe, expect, it } from 'vitest';
import { DEMO_NO_MODEL_TAGS, DEMO_PROJECT } from '@tony/shared';
import { CONTEXT_TAG_PREFIX, DEMO_PLANT, DEMO_SITE, box, nodeBounds } from '../src/index.js';

const tracked = DEMO_PLANT.filter((n) => !n.tag.startsWith(CONTEXT_TAG_PREFIX));
const context = DEMO_PLANT.filter((n) => n.tag.startsWith(CONTEXT_TAG_PREFIX));
const modeled = DEMO_PROJECT.items.filter((i) => !DEMO_NO_MODEL_TAGS.includes(i.tag));
const YELLOW = '#efcd27';

describe('DEMO_PLANT', () => {
  it('tem um nó por item da demonstração com forma no 3D, na ordem dos itens, com a mesma tag, nome e zona', () => {
    expect(tracked).toHaveLength(49);
    expect(tracked.map((n) => n.tag)).toEqual(modeled.map((i) => i.tag));
    expect(tracked.map((n) => n.zoneCode)).toEqual(modeled.map((i) => i.zone));
    expect(tracked.map((n) => n.name)).toEqual(modeled.map((i) => i.name));
  });

  it('as peças sem forma no 3D não têm nó (os documentos não dão forma ao separador de alumínio)', () => {
    const tags = new Set(DEMO_PLANT.map((n) => n.tag));
    for (const t of DEMO_NO_MODEL_TAGS) expect(tags.has(t), t).toBe(false);
    expect(tags.has('SA-01')).toBe(false);
  });

  it('a ambientação fica nos setores do projeto', () => {
    const zones = new Set(DEMO_PROJECT.zones.map((z) => z.code));
    for (const n of DEMO_PLANT) expect(zones.has(n.zoneCode), n.tag).toBe(true);
  });

  it('as peças de ambientação vêm depois dos itens e nenhuma tem tag de item', () => {
    expect(context.length).toBeGreaterThan(0);
    expect(DEMO_PLANT.slice(tracked.length)).toEqual(context);
    const itemTags = new Set(DEMO_PROJECT.items.map((i) => i.tag));
    for (const n of context) expect(itemTags.has(n.tag), n.tag).toBe(false);
    expect(new Set(DEMO_PLANT.map((n) => n.tag)).size).toBe(DEMO_PLANT.length);
  });

  it('só o galpão tem prioridade baixa de clique', () => {
    expect(DEMO_PLANT.filter((n) => n.lowPick).map((n) => n.tag)).toEqual([`${CONTEXT_TAG_PREFIX}GALPAO`]);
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

  it('guarda-corpos e gaiolas saem amarelos, com faces para o clique', () => {
    const guards = DEMO_PLANT.filter((n) => /^(GP|GL|GA)-0\d$/.test(n.tag));
    expect(guards.map((n) => n.tag)).toEqual([
      'GP-01', 'GP-02', 'GP-03', 'GL-01', 'GL-02', 'GL-03', 'GA-01', 'GA-02', 'GA-03', 'GA-04',
    ]);
    for (const n of guards) {
      expect(n.lines.length, n.tag).toBeGreaterThan(10);
      expect(n.lineColors.every((c) => c === YELLOW), n.tag).toBe(true);
      expect(n.faces.length, n.tag).toBeGreaterThan(0);
      expect(n.faceColors.every((c) => c === YELLOW), n.tag).toBe(true);
    }
  });

  it('escadas das faixas da plataforma primária saem amarelas', () => {
    for (const tag of ['PT-01', 'PT-02', 'PT-03']) {
      const n = DEMO_PLANT.find((x) => x.tag === tag)!;
      expect(n.lineColors.filter((c) => c === YELLOW).length, tag).toBeGreaterThan(20);
    }
  });

  it('cada linha de triagem tem as suas peças, lado a lado em z', () => {
    for (const prefix of ['SL', 'FA', 'PT', 'TT', 'BT', 'RS', 'CB', 'TL', 'SM', 'ES', 'TF', 'VS']) {
      const nodes = [1, 2, 3].map((k) => DEMO_PLANT.find((n) => n.tag === `${prefix}-0${k}`)!);
      const zs = nodes.map((n) => {
        const b = nodeBounds(n);
        return (b.min.z + b.max.z) / 2;
      });
      // Linhas 1, 2 e 3 em ordem (espelhadas em z) e sem a mesma posição.
      expect(new Set(zs.map((z) => z.toFixed(1))).size, prefix).toBe(3);
    }
  });

  it('o classificador balístico não tem o tambor da antiga peneira (só faces de 4 vértices)', () => {
    for (const tag of ['CB-01', 'CB-02', 'CB-03']) {
      const n = DEMO_PLANT.find((x) => x.tag === tag)!;
      expect(n.faces.every((f) => f.length === 4), tag).toBe(true);
    }
  });

  it('toda peça tem faces (o holograma clica e preenche pelas faces)', () => {
    for (const n of DEMO_PLANT) expect(n.faces.length, n.tag).toBeGreaterThan(0);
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
