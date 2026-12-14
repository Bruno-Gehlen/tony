import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatBR, type CurvePoint, type IsoDate } from '@tony/shared';
import { fmtPct, fmtPp } from '../../lib/format';
import { linearScale, monthTicks, timeScale } from './scale';
import styles from '../client.module.css';

const W = 900;
const H = 360;
const M = { l: 44, r: 24, t: 26, b: 30 };
const GRID = [0, 25, 50, 75, 100];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function monthLabel(date: string): string {
  return `${MONTHS[Number(date.slice(5, 7)) - 1]}/${date.slice(2, 4)}`;
}

function gap(p: CurvePoint): string {
  return p.actual === null || p.planned === null ? '—' : fmtPp(p.actual - p.planned);
}

/** Último ponto de cada mês, em ordem. */
function monthlyRows(points: CurvePoint[]): CurvePoint[] {
  const byMonth = new Map<string, CurvePoint>();
  for (const p of points) byMonth.set(p.date.slice(0, 7), p);
  return [...byMonth.values()];
}

interface Props {
  points: CurvePoint[];
  today: IsoDate;
  contractDelivery: IsoDate | null;
}

/** Curva S: avanço acumulado planejado × realizado (§6.2 item 3). */
export function SCurve({ points, today, contractDelivery }: Props) {
  const [table, setTable] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const tipId = useId();

  if (points.length === 0) {
    return <p className={styles.empty}>A curva aparece quando o planejamento do projeto for preenchido.</p>;
  }

  const start = points[0]!.date;
  const last = points[points.length - 1]!.date;
  const end = [last, contractDelivery ?? last, today].reduce((a, b) => (b > a ? b : a));
  const pw = W - M.l - M.r;
  const x = timeScale(start, end, [M.l, M.l + pw]);
  const y = linearScale([0, 100], [H - M.b, M.t]);
  const f = (n: number) => n.toFixed(1);

  const line = (key: 'planned' | 'actual'): CurvePoint[] => points.filter((p) => p[key] !== null);
  const path = (pts: CurvePoint[], key: 'planned' | 'actual') =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${f(x(p.date))},${f(y(p[key]!))}`).join('');
  const planned = line('planned');
  const actual = line('actual');
  const actualD = path(actual, 'actual');
  const lastActual = actual[actual.length - 1];
  const area = lastActual
    ? `${actualD}L${f(x(lastActual.date))},${f(y(0))}L${f(x(actual[0]!.date))},${f(y(0))}Z`
    : '';

  let nowIdx = -1;
  points.forEach((p, i) => {
    if (p.date <= today) nowIdx = i;
  });
  const now = nowIdx >= 0 ? points[nowIdx]! : null;
  // A lista pode encolher com o cursor ativo (nova consulta): nunca indexa além do fim.
  const cur = cursor === null ? null : (points[Math.min(cursor, points.length - 1)] ?? null);
  const tickX = x(today);

  const nearest = (clientX: number, rect: DOMRect) => {
    const px = ((clientX - rect.left) / (rect.width || 1)) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(x(points[i]!.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i;
    }
    return best;
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => setCursor(nearest(e.clientX, e.currentTarget.getBoundingClientRect()));
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    setCursor((c) => Math.min(points.length - 1, Math.max(0, (c ?? (nowIdx >= 0 ? nowIdx - dir : 0)) + dir)));
  };

  const label = now
    ? `Curva de avanço: ${now.actual === null ? 'sem realizado' : `${fmtPct(now.actual)} realizado`} e ${fmtPct(now.planned)} planejado em ${formatBR(now.date)}. Use as setas para percorrer as semanas.`
    : 'Curva de avanço planejado e realizado. Use as setas para percorrer as semanas.';

  return (
    <div className={styles.scurve}>
      <div className={styles.scurveBar}>
        <div className={styles.legendInline}>
          <span><i className={styles.lkActual} />Realizado</span>
          <span><i className={styles.lkPlan} />Planejado</span>
        </div>
        <button type="button" className={styles.linkButton} onClick={() => setTable((t) => !t)}>
          {table ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>
      {table ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Mês</th>
              <th className={styles.num}>Planejado</th>
              <th className={styles.num}>Realizado</th>
              <th className={styles.num}>Diferença</th>
            </tr>
          </thead>
          <tbody>
            {monthlyRows(points).map((p) => (
              <tr key={p.date}>
                <td>{monthLabel(p.date)}</td>
                <td className={styles.num}>{fmtPct(p.planned)}</td>
                <td className={styles.num}>{fmtPct(p.actual)}</td>
                <td className={styles.num}>{gap(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className={styles.scurveWrap}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={label}
            aria-describedby={cur ? tipId : undefined}
            tabIndex={0}
            onPointerMove={onMove}
            onPointerLeave={() => setCursor(null)}
            onKeyDown={onKey}
            onBlur={() => setCursor(null)}
          >
            {GRID.map((g) => (
              <g key={g}>
                <line x1={M.l} x2={M.l + pw} y1={f(y(g))} y2={f(y(g))} stroke="var(--line)" />
                <text x={M.l - 8} y={y(g) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{`${g}%`}</text>
              </g>
            ))}
            {monthTicks(start, end).map((t) => (
              <text key={t.date} x={f(x(t.date))} y={H - 10} textAnchor="middle" fontSize={11} fill="var(--muted)">{t.label}</text>
            ))}
            {actual.length > 0 && <path d={area} fill="var(--lime)" fillOpacity={0.12} stroke="none" />}
            {planned.length > 0 && (
              <path data-series="planned" d={path(planned, 'planned')} fill="none" stroke="var(--plan)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}
            {actual.length > 0 && (
              <path data-series="actual" d={actualD} fill="none" stroke="var(--lime)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}
            <line x1={f(tickX)} x2={f(tickX)} y1={M.t - 6} y2={f(y(0))} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={tickX - 6} y={M.t + 2} textAnchor="end" fontSize={11} fill="var(--muted)">Hoje</text>
            {contractDelivery && (
              <g>
                <line x1={f(x(contractDelivery))} x2={f(x(contractDelivery))} y1={M.t - 6} y2={f(y(0))} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" />
                <text x={x(contractDelivery) - 6} y={M.t + 14} textAnchor="end" fontSize={11} fill="var(--muted)">Contrato</text>
              </g>
            )}
            {now && now.actual !== null && (
              <g>
                <circle cx={f(x(now.date))} cy={f(y(now.actual))} r={4.5} fill="var(--lime)" stroke="var(--card)" strokeWidth={2} />
                <text x={x(now.date) + 10} y={y(now.actual) + 18} fontSize={12} fill="var(--text)">{`${fmtPct(now.actual)} realizado`}</text>
              </g>
            )}
            {now && now.planned !== null && (
              <g>
                <circle cx={f(x(now.date))} cy={f(y(now.planned))} r={4.5} fill="var(--plan)" stroke="var(--card)" strokeWidth={2} />
                <text x={x(now.date) - 10} y={y(now.planned) - 9} textAnchor="end" fontSize={12} fill="var(--muted)">{`${fmtPct(now.planned)} planejado`}</text>
              </g>
            )}
            {cur && (
              <g data-testid="scurve-cursor" pointerEvents="none">
                <line x1={f(x(cur.date))} x2={f(x(cur.date))} y1={M.t} y2={f(y(0))} stroke="var(--text)" strokeOpacity={0.35} />
                {cur.planned !== null && <circle cx={f(x(cur.date))} cy={f(y(cur.planned))} r={4.5} fill="var(--plan)" stroke="var(--card)" strokeWidth={2} />}
                {cur.actual !== null && <circle cx={f(x(cur.date))} cy={f(y(cur.actual))} r={4.5} fill="var(--lime)" stroke="var(--card)" strokeWidth={2} />}
              </g>
            )}
          </svg>
          {cur && (
            <div
              id={tipId}
              role="status"
              className={styles.tip}
              style={{ left: `${Math.min(80, Math.max(2, (x(cur.date) / W) * 100))}%` }}
            >
              <strong>{formatBR(cur.date)}</strong>
              <div>Realizado: {fmtPct(cur.actual)}</div>
              <div>Planejado: {fmtPct(cur.planned)}</div>
              <div>Diferença: {gap(cur)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
