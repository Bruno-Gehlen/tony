import { describe, expect, it } from 'vitest';
import { CONTEXT_TAG_PREFIX, DEMO_PLANT, nodeBounds } from '@tony/demo-model';
import { DEMO_NO_MODEL_TAGS, DEMO_PROJECT, type OverviewResponse } from '@tony/shared';
import { ctItem, overviewFixture } from '../../../test/fixtures';
import {
  buildScene,
  clickTarget,
  CONTEXT_HIT,
  declutterLabels,
  frame,
  labelsFor,
  pickTarget,
  shouldAutoSpin,
  type SceneNode,
} from './scene-model';

function demoOverview(): OverviewResponse {
  const zones = DEMO_PROJECT.zones.map((z) => ({
    id: `zone-${z.code.toLowerCase()}`,
    code: z.code,
    name: z.name,
    position: z.position,
    percent: z.code === 'Z4' ? 74 : 50,
    plannedPercent: 60,
    itemCount: DEMO_PROJECT.items.filter((i) => i.zone === z.code).length,
  }));
  const items = DEMO_PROJECT.items.map((it, n) => ({
    ...ctItem,
    id: `item-${it.tag.toLowerCase()}`,
    zoneId: `zone-${it.zone.toLowerCase()}`,
    tag: it.tag,
    name: it.name,
    position: n,
    percent: 40 + n,
    visual: (['outline', 'translucent', 'assembling', 'assembled', 'tested'] as const)[n % 5]!,
  }));
  return { ...overviewFixture, zones, items };
}

const noModelIds = DEMO_NO_MODEL_TAGS.map((t) => `item-${t.toLowerCase()}`);

describe('buildScene', () => {
  it('liga os 49 nós da demonstração aos 49 itens com forma de demoOverview() pela tag; a ambientação vira context', () => {
    const scene = buildScene(DEMO_PLANT, demoOverview());
    const tracked = scene.nodes.filter((n) => !n.tag.startsWith(CONTEXT_TAG_PREFIX));
    const context = scene.nodes.filter((n) => n.tag.startsWith(CONTEXT_TAG_PREFIX));
    expect(tracked).toHaveLength(49);
    expect(tracked.every((n) => n.itemId !== null && n.visual !== 'context')).toBe(true);
    expect(context.length).toBeGreaterThan(0);
    expect(context.every((n) => n.itemId === null && n.visual === 'context')).toBe(true);
    // As 34 peças sem forma no 3D, na ordem dos itens.
    expect(scene.itemsWithoutNode).toHaveLength(34);
    expect(scene.itemsWithoutNode).toContain('item-sa-01');
    expect(scene.itemsWithoutNode).toEqual(noModelIds);
    const cb = scene.nodes.find((n) => n.tag === 'CB-01')!;
    expect(cb.itemId).toBe('item-cb-01');
    expect(cb.zoneId).toBe('zone-z4');
    expect(cb.zoneIndex).toBe(3);
    expect(cb.anchor.y).toBeCloseTo(nodeBounds(cb.node).max.y + 1.2);
    expect(scene.zones).toHaveLength(8);
    expect(scene.zones[3]).toMatchObject({ code: 'Z4', index: 3, percent: 74 });
    // A ambientação fica num setor do projeto (índice válido).
    for (const n of context) expect(n.zoneIndex, n.tag).toBe(DEMO_PROJECT.zones.findIndex((z) => z.code === n.node.zoneCode));
    expect(context.every((n) => n.zoneIndex >= 0 && n.zoneIndex < 8)).toBe(true);
  });

  it('item sem nó vai para itemsWithoutNode; nó sem item vira context sem itemId', () => {
    const ov = demoOverview();
    const items = ov.items.filter((i) => i.tag !== 'CB-01');
    items.push({ ...ctItem, id: 'item-xyz', tag: 'XYZ-01', zoneId: 'zone-z4' });
    const scene = buildScene(DEMO_PLANT, { ...ov, items });
    expect(scene.itemsWithoutNode).toEqual([...noModelIds, 'item-xyz']);
    const cb = scene.nodes.find((n) => n.tag === 'CB-01')!;
    expect(cb).toMatchObject({ itemId: null, visual: 'context', percent: null });
  });

  it('setor só com peças sem forma no 3D não ganha esfera nem rótulo', () => {
    const ov = demoOverview();
    const modeledZ3 = new Set(['RS-01', 'RS-02', 'RS-03']);
    const items = ov.items.filter((i) => !modeledZ3.has(i.tag));
    const scene = buildScene(DEMO_PLANT, { ...ov, items });
    expect(scene.zones.map((z) => z.code)).toEqual(['Z1', 'Z2', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8']);
  });
});

const mk = (tag: string, over: Partial<SceneNode> = {}): SceneNode =>
  ({ tag, itemId: `i-${tag}`, lowPick: false, visual: 'assembled', ...over }) as SceneNode;

describe('pickTarget', () => {
  const nodes = [mk('CIV-01', { lowPick: true }), mk('CT-01'), mk('CTX', { itemId: null, visual: 'context' })];
  it('clique atravessa o galpão: hits [CIV-01 d=5, CT-01 d=9] → CT-01', () => {
    expect(pickTarget([{ tag: 'CIV-01', distance: 5 }, { tag: 'CT-01', distance: 9 }], nodes)).toBe('CT-01');
  });
  it('só o galpão no raio → CIV-01; só context → null', () => {
    expect(pickTarget([{ tag: 'CIV-01', distance: 5 }], nodes)).toBe('CIV-01');
    expect(pickTarget([{ tag: 'CTX', distance: 1 }], nodes)).toBeNull();
    expect(pickTarget([], nodes)).toBeNull();
  });
});

describe('clickTarget', () => {
  const nodes = [mk('CIV-01', { lowPick: true }), mk('CT-01'), mk('CTX', { itemId: null, visual: 'context' })];
  it('peça com item → a tag; nada no raio → null; só contexto → CONTEXT_HIT', () => {
    expect(clickTarget([{ tag: 'CTX', distance: 1 }, { tag: 'CT-01', distance: 3 }], nodes)).toBe('CT-01');
    expect(clickTarget([], nodes)).toBeNull();
    expect(clickTarget([{ tag: 'CTX', distance: 1 }], nodes)).toBe(CONTEXT_HIT);
  });
});

describe('frame', () => {
  it('enquadra a esfera: distância cresce com o raio e o alvo é o centro', () => {
    const c = { x: 10, y: 2, z: -4 };
    const a = frame({ center: c, radius: 5 }, 45, 1.5);
    const b = frame({ center: c, radius: 10 }, 45, 1.5);
    const dist = (p: { position: { x: number; y: number; z: number } }) =>
      Math.hypot(p.position.x - c.x, p.position.y - c.y, p.position.z - c.z);
    expect(a.target).toEqual(c);
    expect(dist(b)).toBeCloseTo(dist(a) * 2);
    expect(dist(a)).toBeGreaterThan(5 * 1.15);
    expect(a.position.y).toBeGreaterThan(c.y);
    const narrow = frame({ center: c, radius: 5 }, 45, 0.5);
    expect(dist(narrow)).toBeGreaterThan(dist(a));
  });
});

describe('frame com caixa', () => {
  const c = { x: 38, y: 6, z: 18 };
  const half = { x: 38, y: 6, z: 18 };
  const radius = Math.hypot(half.x, half.y, half.z);
  const dist = (p: { position: { x: number; y: number; z: number } }) =>
    Math.hypot(p.position.x - c.x, p.position.y - c.y, p.position.z - c.z);

  it('galpão baixo e comprido: chega mais perto que a esfera, sem passar dela', () => {
    const sphere = frame({ center: c, radius }, 40, 1.6);
    const boxed = frame({ center: c, radius, half }, 40, 1.6);
    expect(dist(boxed)).toBeLessThan(dist(sphere));
    expect(boxed.target).toEqual(c);
  });

  it('todos os cantos da caixa ficam dentro do campo de visão (largo e estreito)', () => {
    for (const aspect of [1.6, 0.5]) {
      const f = frame({ center: c, radius, half }, 40, aspect);
      const fwd = { x: c.x - f.position.x, y: c.y - f.position.y, z: c.z - f.position.z };
      const n = Math.hypot(fwd.x, fwd.y, fwd.z);
      const F = { x: fwd.x / n, y: fwd.y / n, z: fwd.z / n };
      const rl = Math.hypot(F.x, F.z);
      const R = { x: -F.z / rl, y: 0, z: F.x / rl };
      const U = { x: R.y * F.z - R.z * F.y, y: R.z * F.x - R.x * F.z, z: R.x * F.y - R.y * F.x };
      const vHalf = (40 * Math.PI) / 360;
      const hHalf = Math.atan(Math.tan(vHalf) * aspect);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const p = { x: c.x + sx * half.x - f.position.x, y: c.y + sy * half.y - f.position.y, z: c.z + sz * half.z - f.position.z };
        const depth = p.x * F.x + p.y * F.y + p.z * F.z;
        const r = p.x * R.x + p.y * R.y + p.z * R.z;
        const u = p.x * U.x + p.y * U.y + p.z * U.z;
        expect(Math.abs(r) / depth).toBeLessThanOrEqual(Math.tan(hHalf) + 1e-9);
        expect(Math.abs(u) / depth).toBeLessThanOrEqual(Math.tan(vHalf) + 1e-9);
      }
    }
  });
});

describe('labelsFor', () => {
  const scene = buildScene(DEMO_PLANT, demoOverview());
  it('visão geral tem um rótulo por setor "Z4 · CLASSIFICAÇÃO" "74%"; no celular, nenhum sem seleção', () => {
    const l = labelsFor({ selectedItemTag: null, selectedZoneCode: null, mobile: false }, scene);
    expect(l).toHaveLength(8);
    expect(l.find((x) => x.key === 'zone:Z4')).toMatchObject({ title: 'Z4 · CLASSIFICAÇÃO', value: '74%', tone: 'zone' });
    expect(labelsFor({ selectedItemTag: null, selectedZoneCode: null, mobile: true }, scene)).toEqual([]);
  });
  it('zona selecionada: um por item com peça; item selecionado: só ele; celular: só o item', () => {
    const z = labelsFor({ selectedItemTag: null, selectedZoneCode: 'Z1', mobile: false }, scene);
    expect(z.map((x) => x.title)).toEqual(['SL-01', 'SL-02', 'SL-03', 'FA-01', 'FA-02', 'FA-03']);
    expect(z.every((x) => x.tone === 'item')).toBe(true);
    // Classificação: 22 peças, só as 9 com forma no 3D ganham rótulo.
    const z4 = labelsFor({ selectedItemTag: null, selectedZoneCode: 'Z4', mobile: false }, scene);
    expect(z4.map((x) => x.title)).toEqual(['CB-01', 'CB-02', 'CB-03', 'TL-01', 'TL-02', 'TL-03', 'GL-01', 'GL-02', 'GL-03']);
    const i = labelsFor({ selectedItemTag: 'CB-01', selectedZoneCode: 'Z4', mobile: false }, scene);
    expect(i).toHaveLength(1);
    expect(i[0]).toMatchObject({ tone: 'selected', title: 'CB-01' });
    expect(labelsFor({ selectedItemTag: 'CB-01', selectedZoneCode: 'Z4', mobile: true }, scene)).toHaveLength(1);
    expect(labelsFor({ selectedItemTag: 'CB-01', selectedZoneCode: null, mobile: true }, scene)[0]!.key).toBe('item:CB-01');
    // Item sem peça no 3D selecionado: nenhum rótulo de item; volta para os rótulos do setor.
    const pn = labelsFor({ selectedItemTag: 'PN-01', selectedZoneCode: 'Z8', mobile: false }, scene);
    expect(pn.map((x) => x.title)).toEqual(['GA-01', 'GA-02', 'GA-03', 'GA-04']);
  });
});

describe('declutterLabels', () => {
  const box = (key: string, x: number, y: number, w = 100, h = 24) => ({ key, x, y, w, h });
  it('rótulos que não se tocam ficam onde estão', () => {
    const out = declutterLabels([box('a', 0, 0), box('b', 200, 0), box('c', 0, 100)], 4);
    expect([...out.values()]).toEqual([0, 0, 0]);
  });
  it('sobrepostos: o de baixo fica; o de cima sobe até sair, sem trocar a ordem', () => {
    // Visão geral da demonstração (1440×900): Z1 e Z2 se sobrepunham.
    const z0 = box('Z0', 775, 361, 226);
    const z1 = box('Z1', 670, 387, 143);
    const z2 = box('Z2', 727, 403, 256);
    const z3 = box('Z3', 927, 437, 136);
    const out = declutterLabels([z0, z1, z2, z3], 4);
    expect(out.get('Z3')).toBe(0);
    expect(out.get('Z2')).toBe(0);
    expect(out.get('Z1')).toBe(403 - 4 - 24 - 387);
    const placed = [z0, z1, z2, z3].map((b) => ({ ...b, y: b.y + out.get(b.key)! }));
    for (const a of placed) {
      for (const b of placed) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `${a.key} × ${b.key}`).toBe(false);
      }
    }
    // A ordem vertical continua a mesma: Z0 acima de Z1, acima de Z2.
    expect(placed[0]!.y).toBeLessThan(placed[1]!.y);
    expect(placed[1]!.y).toBeLessThan(placed[2]!.y);
  });
});

describe('shouldAutoSpin', () => {
  it('gira só sem seleção, sem movimento reduzido e depois de 5 s parado', () => {
    expect(shouldAutoSpin({ hasSelection: false, reduced: false, idleMs: 5000 })).toBe(true);
    expect(shouldAutoSpin({ hasSelection: false, reduced: false, idleMs: 4999 })).toBe(false);
    expect(shouldAutoSpin({ hasSelection: false, reduced: true, idleMs: 60000 })).toBe(false);
  });
  it('qualquer seleção para o giro, mesmo de item sem peça no modelo 3D', () => {
    expect(shouldAutoSpin({ hasSelection: true, reduced: false, idleMs: 60000 })).toBe(false);
  });
});
