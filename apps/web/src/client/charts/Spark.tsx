import { fmtPct } from '../../lib/format';
import { linearScale } from './scale';

const W = 120;
const H = 32;
const PAD = 2;

/** Minigráfico do progresso: linha lima, sem eixos. Menos de 2 pontos → nada. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const x = linearScale([0, values.length - 1], [PAD, W - PAD]);
  const y = linearScale([Math.min(...values), Math.max(...values)], [H - PAD, PAD]);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg
      role="img"
      aria-label={`Últimas semanas: de ${fmtPct(values[0]!)} a ${fmtPct(values.at(-1)!)}`}
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
    >
      <polyline points={points} fill="none" stroke="var(--lime)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
