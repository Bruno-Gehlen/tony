import { SITUATION_LABEL, type Situation } from '@tony/shared';
import { Badge } from './Badge';

const ICON: Record<Situation, string> = { on_track: '✓', attention: '!', late: '▲' };
const TONE = { on_track: 'ok', attention: 'warn', late: 'bad' } as const;

/** Situação sempre com ícone + rótulo; sem situação (item sem planejamento) → "—". */
export function SituationBadge({ situation }: { situation: Situation | null }) {
  if (!situation) return <span>—</span>;
  return (
    <Badge tone={TONE[situation]}>
      <span aria-hidden="true">{ICON[situation]}&nbsp;</span>
      {SITUATION_LABEL[situation]}
    </Badge>
  );
}
