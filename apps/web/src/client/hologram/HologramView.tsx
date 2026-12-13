import type { OverviewResponse } from '@tony/shared';

export interface HologramViewProps {
  projectId: string;
  overview: OverviewResponse;
  /** `false` enquanto o modo Dados está na tela: o holograma para de renderizar. */
  active: boolean;
}

/** Provisório: a Tarefa 8 implementa o HUD e o canvas. */
export function HologramView({ active }: HologramViewProps) {
  return (
    <section aria-label="Holograma" data-active={active}>
      <p>O holograma chega em breve.</p>
    </section>
  );
}
