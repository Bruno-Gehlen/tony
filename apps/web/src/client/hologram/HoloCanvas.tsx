import type { PaintMode } from '../tracking/use-tracking-url';
import type { Scene } from './scene-model';

/** O que está selecionado: item pela `tag`, zona pelo `code`. */
export interface HoloSelection {
  kind: 'item' | 'zone';
  key: string;
}

export interface HoloCanvasProps {
  scene: Scene;
  paint: PaintMode;
  selected: HoloSelection | null;
  hoveredTag: string | null;
  onHover(tag: string | null): void;
  /** Tag já filtrada por `pickTarget` (peça de contexto → `null`); `null` = clique no vazio. */
  onPick(tag: string | null): void;
  /** `false` enquanto o modo Dados está na tela: para de renderizar. */
  active: boolean;
  mobile: boolean;
  /** O navegador perdeu o contexto WebGL: a tela volta para o modo Dados. */
  onContextLost(): void;
}

/** Provisório: a Tarefa 9 troca o corpo pelo canvas WebGL, mantendo `HoloCanvasProps`. */
export function HoloCanvas(_props: HoloCanvasProps) {
  return <div data-testid="holo-canvas" />;
}

export default HoloCanvas;
