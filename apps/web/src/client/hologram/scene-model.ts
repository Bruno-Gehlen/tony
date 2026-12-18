import { nodeBounds, type DemoNode, type Vec3 } from '@tony/demo-model';
import type { OverviewResponse, VisualState } from '@tony/shared';
import { fmtPct } from '../../lib/format';

export interface SceneNode {
  tag: string;
  itemId: string | null;
  zoneId: string | null;
  zoneIndex: number;
  name: string;
  lowPick: boolean;
  visual: VisualState | 'context';
  percent: number | null;
  center: Vec3;
  radius: number;
  anchor: Vec3;
  node: DemoNode;
}

export interface SceneZone {
  id: string;
  code: string;
  name: string;
  index: number;
  percent: number | null;
  center: Vec3;
  radius: number;
  anchor: Vec3;
}

export interface Scene {
  nodes: SceneNode[];
  zones: SceneZone[];
  itemsWithoutNode: string[];
}

interface Box {
  min: Vec3;
  max: Vec3;
}

const ANCHOR_LIFT = 1.2;

function sphereOf(b: Box): { center: Vec3; radius: number; anchor: Vec3 } {
  const center = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
  const radius = Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2;
  return { center, radius, anchor: { x: center.x, y: b.max.y + ANCHOR_LIFT, z: center.z } };
}

function union(boxes: Box[]): Box {
  return {
    min: {
      x: Math.min(...boxes.map((b) => b.min.x)),
      y: Math.min(...boxes.map((b) => b.min.y)),
      z: Math.min(...boxes.map((b) => b.min.z)),
    },
    max: {
      x: Math.max(...boxes.map((b) => b.max.x)),
      y: Math.max(...boxes.map((b) => b.max.y)),
      z: Math.max(...boxes.map((b) => b.max.z)),
    },
  };
}

export function buildScene(plant: readonly DemoNode[], overview: OverviewResponse): Scene {
  const zonesSorted = [...overview.zones].sort((a, b) => a.position - b.position);
  const zoneIndexById = new Map(zonesSorted.map((z, i) => [z.id, i]));
  const zoneIndexByCode = new Map(zonesSorted.map((z, i) => [z.code, i]));
  const itemByTag = new Map(overview.items.map((i) => [i.tag, i]));
  const plantTags = new Set(plant.map((n) => n.tag));

  const boxes = new Map<string, Box>();
  const nodes: SceneNode[] = plant.map((node) => {
    const box = nodeBounds(node);
    boxes.set(node.tag, box);
    const sphere = sphereOf(box);
    const item = itemByTag.get(node.tag);
    if (!item) {
      return {
        tag: node.tag,
        itemId: null,
        zoneId: null,
        zoneIndex: zoneIndexByCode.get(node.zoneCode) ?? 0,
        name: node.name,
        lowPick: node.lowPick,
        visual: 'context',
        percent: null,
        ...sphere,
        node,
      };
    }
    return {
      tag: node.tag,
      itemId: item.id,
      zoneId: item.zoneId,
      zoneIndex: zoneIndexById.get(item.zoneId) ?? 0,
      name: item.name,
      lowPick: node.lowPick,
      visual: item.visual,
      percent: item.percent,
      ...sphere,
      node,
    };
  });

  const zones: SceneZone[] = [];
  zonesSorted.forEach((z, index) => {
    const members = nodes.filter((n) => n.zoneId === z.id);
    if (members.length === 0) return;
    zones.push({
      id: z.id,
      code: z.code,
      name: z.name,
      index,
      percent: z.percent,
      ...sphereOf(union(members.map((n) => boxes.get(n.tag)!))),
    });
  });

  const itemsWithoutNode = overview.items.filter((i) => !plantTags.has(i.tag)).map((i) => i.id);
  return { nodes, zones, itemsWithoutNode };
}

/** Escolhe a peça clicada: ignora contexto e prefere qualquer peça a uma `lowPick` (galpão). */
export function pickTarget(hits: { tag: string; distance: number }[], nodes: SceneNode[]): string | null {
  const byTag = new Map(nodes.map((n) => [n.tag, n]));
  const valid = hits
    .filter((h) => {
      const n = byTag.get(h.tag);
      return n !== undefined && n.visual !== 'context';
    })
    .sort((a, b) => a.distance - b.distance);
  const solid = valid.find((h) => !byTag.get(h.tag)!.lowPick);
  return (solid ?? valid[0])?.tag ?? null;
}

/** Clique que acertou só peças de contexto (cinza, sem item): não faz nada. */
export const CONTEXT_HIT: unique symbol = Symbol('context-hit');

/**
 * Resultado de um clique: a tag da peça (como `pickTarget`), `null` quando o raio não acertou
 * nada (clique no vazio limpa a seleção) ou `CONTEXT_HIT` quando acertou só contexto.
 */
export function clickTarget(
  hits: { tag: string; distance: number }[],
  nodes: SceneNode[],
): string | null | typeof CONTEXT_HIT {
  const tag = pickTarget(hits, nodes);
  if (tag !== null) return tag;
  return hits.length > 0 ? CONTEXT_HIT : null;
}

const AZIMUTH = (35 * Math.PI) / 180;
const ELEVATION = (30 * Math.PI) / 180;
const MARGIN = 1.15;

/** Direção (unitária) do centro para a câmera: de cima e de lado. */
const VIEW_DIR: Vec3 = {
  x: Math.cos(ELEVATION) * Math.sin(AZIMUTH),
  y: Math.sin(ELEVATION),
  z: Math.cos(ELEVATION) * Math.cos(AZIMUTH),
};

/**
 * Câmera que enquadra o alvo com folga, de cima e de lado. Com `half` (meias-medidas da caixa), o
 * enquadramento segue a caixa: um galpão baixo e comprido ocupa a tela, em vez da esfera que o envolve.
 */
export function frame(
  target: { center: Vec3; radius: number; half?: Vec3 },
  fovDeg: number,
  aspect: number,
): { position: Vec3; target: Vec3 } {
  const vHalf = (fovDeg * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  let dist = (target.radius * MARGIN) / Math.sin(Math.min(vHalf, hHalf));
  if (target.half) {
    const fwd = { x: -VIEW_DIR.x, y: -VIEW_DIR.y, z: -VIEW_DIR.z };
    const rl = Math.hypot(fwd.z, fwd.x);
    const right = { x: -fwd.z / rl, y: 0, z: fwd.x / rl };
    const up = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };
    const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
    let need = 0;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const c = { x: sx * target.half.x, y: sy * target.half.y, z: sz * target.half.z };
      const depth = dot(c, fwd);
      need = Math.max(
        need,
        (Math.abs(dot(c, right)) * MARGIN) / Math.tan(hHalf) - depth,
        (Math.abs(dot(c, up)) * MARGIN) / Math.tan(vHalf) - depth,
      );
    }
    dist = Math.min(dist, need);
  }
  const { center } = target;
  return {
    position: {
      x: center.x + dist * VIEW_DIR.x,
      y: center.y + dist * VIEW_DIR.y,
      z: center.z + dist * VIEW_DIR.z,
    },
    target: { ...center },
  };
}

export interface SceneLabel {
  key: string;
  anchor: Vec3;
  title: string;
  value: string;
  tone: 'zone' | 'item' | 'selected';
}

export function labelsFor(
  state: { selectedItemTag: string | null; selectedZoneCode: string | null; mobile: boolean },
  scene: Pick<Scene, 'nodes' | 'zones'>,
): SceneLabel[] {
  const itemLabel = (n: SceneNode, tone: 'item' | 'selected'): SceneLabel => ({
    key: `item:${n.tag}`,
    anchor: n.anchor,
    title: n.tag,
    value: fmtPct(n.percent),
    tone,
  });
  const selected = state.selectedItemTag
    ? scene.nodes.find((n) => n.tag === state.selectedItemTag && n.itemId !== null)
    : undefined;
  if (selected) return [itemLabel(selected, 'selected')];
  if (state.mobile) return [];
  if (state.selectedZoneCode) {
    const zone = scene.zones.find((z) => z.code === state.selectedZoneCode);
    if (zone) return scene.nodes.filter((n) => n.zoneId === zone.id && n.itemId !== null).map((n) => itemLabel(n, 'item'));
  }
  return scene.zones.map((z) => ({
    key: `zone:${z.code}`,
    anchor: z.anchor,
    title: `${z.code} · ${z.name.toUpperCase()}`,
    value: fmtPct(z.percent),
    tone: 'zone' as const,
  }));
}

export interface LabelBox {
  key: string;
  /** Canto superior esquerdo e tamanho, em px na tela. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Desencavala rótulos na tela: o mais baixo fica no lugar e cada um acima que encosta num já
 * posicionado sobe até ficar `gap` px acima dele. A ordem vertical não muda. Devolve o
 * deslocamento vertical (px, ≤ 0) de cada rótulo pela `key`.
 */
export function declutterLabels(boxes: readonly LabelBox[], gap: number): Map<string, number> {
  const order = [...boxes].sort((a, b) => b.y - a.y || a.key.localeCompare(b.key));
  const placed: LabelBox[] = [];
  const out = new Map<string, number>();
  for (const box of order) {
    let y = box.y;
    for (let moved = true; moved; ) {
      moved = false;
      for (const p of placed) {
        const overlap =
          box.x < p.x + p.w && p.x < box.x + box.w && y < p.y + p.h + gap && p.y < y + box.h + gap;
        if (overlap) {
          y = p.y - gap - box.h;
          moved = true;
        }
      }
    }
    placed.push({ ...box, y });
    out.set(box.key, y - box.y);
  }
  return out;
}

/**
 * Tons de rótulo que se espalham na tela para não se sobreporem: os de zona (visão geral) e os
 * de item (foco num setor, onde peças da mesma linha têm quase a mesma âncora). O selecionado e o
 * do hover ficam na âncora.
 */
export const SPREAD_TONES: ReadonlySet<string> = new Set(['zone', 'item']);

/**
 * Espalha os rótulos de `SPREAD_TONES` com `declutterLabels`. `place` dá a caixa do rótulo na tela
 * (canto superior esquerdo e tamanho, em px) ou `null` quando ele não aparece (atrás da câmera).
 * Devolve o deslocamento vertical (px, ≤ 0) de cada rótulo espalhado pela `key`.
 */
export function spreadLabels<L extends { key: string; tone: string }>(
  labels: readonly L[],
  place: (label: L) => Omit<LabelBox, 'key'> | null,
  gap: number,
): Map<string, number> {
  const boxes: LabelBox[] = [];
  for (const label of labels) {
    if (!SPREAD_TONES.has(label.tone)) continue;
    const box = place(label);
    if (box) boxes.push({ key: label.key, ...box });
  }
  return declutterLabels(boxes, gap);
}

/** Tempo parado antes do giro automático da visão geral. */
export const IDLE_BEFORE_SPIN_MS = 5000;

/**
 * Giro automático da câmera: só na visão geral sem nada selecionado (inclusive item sem peça no
 * modelo 3D, que não move a câmera mas é seleção), sem movimento reduzido e depois de 5 s parado.
 */
export function shouldAutoSpin(state: { hasSelection: boolean; reduced: boolean; idleMs: number }): boolean {
  return !state.hasSelection && !state.reduced && state.idleMs >= IDLE_BEFORE_SPIN_MS;
}
