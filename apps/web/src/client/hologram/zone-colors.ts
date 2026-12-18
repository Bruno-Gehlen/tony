import type { OverviewResponse } from '@tony/shared';
import { ZONE_PALETTE } from './holo-visual';

type Zone = OverviewResponse['zones'][number];

/** Zonas pela ordem (`position`): é a mesma ordem que dá a cor no modo Zona (`buildScene`). */
export function sortedZones(zones: readonly Zone[]): Zone[] {
  return [...zones].sort((a, b) => a.position - b.position);
}

/** Cor do modo Zona para a zona na posição `index` da lista ordenada, repetindo depois da última cor da paleta. */
export function zoneColor(index: number): string {
  return ZONE_PALETTE[index % ZONE_PALETTE.length]!;
}
