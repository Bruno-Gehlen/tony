import type { VisualState } from '@tony/shared';

export type PaintMode = 'projeto' | 'status' | 'zona';

export interface VisualParams {
  color: string;
  fill: number;
  edge: number;
  dashed: boolean;
  pulse: boolean;
  glow: boolean;
  /** "Pintar por: Projeto": cada face com a cor do projeto, translúcida (`fill` é a opacidade). */
  project: boolean;
}

export const LIME = '#c4ec54';
export const CONTEXT_COLOR = '#68806f';

export const STATUS_COLOR: Record<VisualState, string> = {
  outline: '#96a89e',
  translucent: '#5aa8e8',
  assembling: '#e3b33a',
  assembled: '#4fb36d',
  tested: '#c8e54a',
};

/** Opacidade das cores do projeto (peças com item e peças de ambientação). */
export const PROJECT_OPACITY = 0.55;
const PROJECT_CONTEXT_OPACITY = 0.42;
/** Arestas no modo "Projeto": a cor da peça puxada para este tom claro, legível sobre o fundo escuro. */
export const PROJECT_EDGE = '#e6ede8';

export const ZONE_PALETTE = ['#b9c6be', '#5aa8e8', '#9d84ea', '#45d3c0', '#e3b33a', '#e0735a', '#e58fb5', '#8cc66a', '#c9a27a'] as const;

type Base = Omit<VisualParams, 'color' | 'project'>;

const BASE: Record<VisualState | 'context', Base> = {
  outline: { fill: 0, edge: 0.55, dashed: true, pulse: false, glow: false },
  translucent: { fill: 0.1, edge: 0.8, dashed: false, pulse: false, glow: false },
  assembling: { fill: 0.22, edge: 0.95, dashed: false, pulse: true, glow: false },
  assembled: { fill: 0.55, edge: 1, dashed: false, pulse: false, glow: false },
  tested: { fill: 0.75, edge: 1, dashed: false, pulse: false, glow: true },
  context: { fill: 0.04, edge: 0.35, dashed: false, pulse: false, glow: false },
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function visualParams(
  v: VisualState | 'context',
  paint: PaintMode,
  zoneIndex: number,
  state: { hovered: boolean; dimmed: boolean },
): VisualParams {
  if (paint === 'projeto') {
    let fill = v === 'context' ? PROJECT_CONTEXT_OPACITY : PROJECT_OPACITY;
    let edge = v === 'context' ? 0.3 : 0.6;
    if (state.hovered) {
      fill += 0.15;
      edge = 0.9;
    }
    if (state.dimmed) {
      fill *= 0.25;
      edge *= 0.25;
    }
    return { color: LIME, fill: clamp01(fill), edge: clamp01(edge), dashed: false, pulse: false, glow: false, project: true };
  }
  const base = BASE[v];
  let color = LIME;
  if (v === 'context') color = CONTEXT_COLOR;
  else if (paint === 'status') color = STATUS_COLOR[v];
  else if (paint === 'zona') color = ZONE_PALETTE[((zoneIndex % ZONE_PALETTE.length) + ZONE_PALETTE.length) % ZONE_PALETTE.length]!;

  let { fill, edge } = base;
  if (state.hovered) {
    fill += 0.15;
    edge = 1;
  }
  if (state.dimmed) {
    fill *= 0.25;
    edge *= 0.25;
  }
  return { color, fill: clamp01(fill), edge: clamp01(edge), dashed: base.dashed, pulse: base.pulse, glow: base.glow, project: false };
}
