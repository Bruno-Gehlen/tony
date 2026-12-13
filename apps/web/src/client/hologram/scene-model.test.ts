import { describe, expect, it } from 'vitest';
import { DEMO_PLANT } from '@tony/demo-model';
import { DEMO_PROJECT, type OverviewResponse } from '@tony/shared';
import { ctItem, overviewFixture } from '../../../test/fixtures';
import { buildScene, frame, labelsFor, pickTarget, type SceneNode } from './scene-model';

function demoOverview(): OverviewResponse {
  const zones = DEMO_PROJECT.zones.map((z) => ({
    id: `zone-${z.code.toLowerCase()}`,
    code: z.code,
    name: z.name,
    position: z.position,
    percent: z.code === 'Z3' ? 74 : 50,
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

describe('buildScene', () => {
  it('liga os 13 nós da demonstração aos 13 itens de demoOverview() pela tag', () => {
    const scene = buildScene(DEMO_PLANT, demoOverview());
    expect(scene.nodes).toHaveLength(13);
    expect(scene.nodes.every((n) => n.itemId !== null && n.visual !== 'context')).toBe(true);
    expect(scene.itemsWithoutNode).toEqual([]);
    const ct = scene.nodes.find((n) => n.tag === 'CT-01')!;
    expect(ct.itemId).toBe('item-ct-01');
    expect(ct.zoneId).toBe('zone-z3');
    expect(ct.zoneIndex).toBe(3);
    expect(ct.anchor.y).toBeCloseTo(ct.node.faces.flat().reduce((m, p) => Math.max(m, p.y), -Infinity) + 1.2);
    expect(scene.zones).toHaveLength(6);
    expect(scene.zones[3]).toMatchObject({ code: 'Z3', index: 3, percent: 74 });
  });

  it('item sem nó vai para itemsWithoutNode; nó sem item vira context sem itemId', () => {
    const ov = demoOverview();
    const items = ov.items.filter((i) => i.tag !== 'CT-01');
    items.push({ ...ctItem, id: 'item-xyz', tag: 'XYZ-01', zoneId: 'zone-z3' });
    const scene = buildScene(DEMO_PLANT, { ...ov, items });
    expect(scene.itemsWithoutNode).toEqual(['item-xyz']);
    const ct = scene.nodes.find((n) => n.tag === 'CT-01')!;
    expect(ct).toMatchObject({ itemId: null, visual: 'context', percent: null });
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

describe('labelsFor', () => {
  const scene = buildScene(DEMO_PLANT, demoOverview());
  it('visão geral tem um rótulo por zona "Z3 · CATAÇÃO" "74%"; no celular, nenhum sem seleção', () => {
    const l = labelsFor({ selectedItemTag: null, selectedZoneCode: null, mobile: false }, scene);
    expect(l).toHaveLength(6);
    expect(l.find((x) => x.key === 'zone:Z3')).toMatchObject({ title: 'Z3 · CATAÇÃO', value: '74%', tone: 'zone' });
    expect(labelsFor({ selectedItemTag: null, selectedZoneCode: null, mobile: true }, scene)).toEqual([]);
  });
  it('zona selecionada: um por item; item selecionado: só ele; celular: só o item', () => {
    const z = labelsFor({ selectedItemTag: null, selectedZoneCode: 'Z1', mobile: false }, scene);
    expect(z.map((x) => x.tone)).toEqual(['item', 'item']);
    const i = labelsFor({ selectedItemTag: 'CT-01', selectedZoneCode: 'Z3', mobile: false }, scene);
    expect(i).toHaveLength(1);
    expect(i[0]).toMatchObject({ tone: 'selected', title: 'CT-01' });
    expect(labelsFor({ selectedItemTag: 'CT-01', selectedZoneCode: 'Z3', mobile: true }, scene)).toHaveLength(1);
    expect(labelsFor({ selectedItemTag: 'CT-01', selectedZoneCode: null, mobile: true }, scene)[0]!.key).toBe('item:CT-01');
  });
});
