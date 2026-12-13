import { formatBR, SITUATION_LABEL, todayInSaoPaulo, type IsoDate, type OverviewResponse, type Situation } from '@tony/shared';
import { fmtDeviation } from '../../lib/format';
import { monthTicks, timeScale } from './scale';
import styles from '../client.module.css';

type Zone = OverviewResponse['zones'][number];
type Row = OverviewResponse['fieldSchedule'][number];

const W = 600;
const ICON: Record<Situation, string> = { on_track: '✓', attention: '!', late: '▲' };

interface Band {
  key: 'planned' | 'actual' | 'forecast' | 'over';
  from: IsoDate | null;
  to: IsoDate | null;
  fill: string;
  opacity: number;
  label: string;
}

const min = (a: IsoDate, b: IsoDate) => (a < b ? a : b);

function bandsOf(r: Row, today: IsoDate): Band[] {
  const lime = 'var(--lime)';
  const bands: Band[] = [
    { key: 'planned', from: r.plannedStart, to: r.plannedEnd, fill: lime, opacity: 0.16, label: 'Planejado' },
    { key: 'actual', from: r.actualStart, to: r.forecastEnd ? min(today, r.forecastEnd) : null, fill: lime, opacity: 1, label: 'Executado' },
    { key: 'forecast', from: r.forecastEnd ? today : null, to: r.forecastEnd, fill: lime, opacity: 0.45, label: 'Previsão' },
  ];
  if (r.plannedEnd && r.forecastEnd && r.forecastEnd > r.plannedEnd) {
    bands.push({ key: 'over', from: r.plannedEnd, to: r.forecastEnd, fill: '#fbb315', opacity: 1, label: 'Além do prazo' });
  }
  // Faixa com ponta nula ou invertida não é desenhada.
  return bands.filter((b) => b.from !== null && b.to !== null && b.to > b.from);
}

/** Cronograma de campo por zona (§6.2 item 7). */
export function FieldSchedule({ zones, schedule, today = todayInSaoPaulo() }: { zones: Zone[]; schedule: Row[]; today?: IsoDate }) {
  const zoneOf = new Map(zones.map((z) => [z.id, z]));
  const rows = schedule.filter((r) => zoneOf.has(r.zoneId));
  const dates = rows.flatMap((r) => [r.plannedStart, r.plannedEnd, r.actualStart, r.forecastEnd]).filter((d): d is IsoDate => d !== null);
  if (dates.length === 0) {
    return <p className={styles.empty}>O cronograma de campo aparece quando as etapas de campo forem planejadas.</p>;
  }
  const start = dates.reduce((a, b) => (b < a ? b : a));
  const end = dates.reduce((a, b) => (b > a ? b : a));
  const x = timeScale(start, end, [0, W]);
  const f = (n: number) => n.toFixed(1);
  const todayVisible = today >= start && today <= end;
  const ticks = monthTicks(start, end);

  return (
    <div className={styles.fieldSchedule}>
      <div className={styles.legendInline}>
        <span><i className={styles.lkPlanned} />Planejado</span>
        <span><i className={styles.lkActual} />Executado</span>
        <span><i className={styles.lkForecast} />Previsão</span>
        <span><i className={styles.lkOver} />Além do prazo</span>
      </div>
      <div className={styles.fsAxis}>
        <svg viewBox={`0 0 ${W} 22`} width="100%" aria-hidden="true">
          {ticks.map((t) => (
            <text key={t.date} x={f(x(t.date))} y={14} fontSize={11} fill="var(--muted)">{t.label}</text>
          ))}
          {todayVisible && <text x={f(x(today))} y={21} textAnchor="middle" fontSize={11} fill="var(--text)">Hoje</text>}
        </svg>
      </div>
      <ul className={styles.fsRows}>
        {rows.map((r) => {
          const z = zoneOf.get(r.zoneId)!;
          const bands = bandsOf(r, today);
          return (
            <li key={r.zoneId} className={styles.fsRow}>
              <span className={styles.fsZone}>{`${z.code} · ${z.name}`}</span>
              <svg viewBox={`0 0 ${W} 28`} width="100%" role="img" aria-label={`Cronograma de ${z.code} · ${z.name}: ${bands.map((b) => b.label).join(', ') || 'sem datas'}`}>
                {ticks.map((t) => (
                  <line key={t.date} x1={f(x(t.date))} x2={f(x(t.date))} y1={0} y2={28} stroke="var(--line)" />
                ))}
                {bands.map((b) => (
                  <rect
                    key={b.key}
                    data-band={b.key}
                    x={f(x(b.from!))}
                    width={f(x(b.to!) - x(b.from!))}
                    y={b.key === 'planned' ? 4 : 8}
                    height={b.key === 'planned' ? 20 : 12}
                    rx={4}
                    fill={b.fill}
                    fillOpacity={b.opacity}
                  >
                    <title>{`${b.label}: ${formatBR(b.from!)} a ${formatBR(b.to!)}`}</title>
                  </rect>
                ))}
                {todayVisible && (
                  <line x1={f(x(today))} x2={f(x(today))} y1={0} y2={28} stroke="var(--text)" strokeOpacity={0.6} strokeDasharray="4 3" />
                )}
              </svg>
              <span className={styles.fsInfo}>
                {r.situation ? (
                  <span data-situation={r.situation}>
                    <span aria-hidden="true">{ICON[r.situation]}&nbsp;</span>
                    {SITUATION_LABEL[r.situation]}
                  </span>
                ) : (
                  <span>—</span>
                )}
                <span>{r.forecastEnd ? `término ${formatBR(r.forecastEnd).slice(0, 5)}` : '—'}</span>
                <span>{fmtDeviation(r.deviationDays)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
