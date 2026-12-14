import { formatBR, type OverviewResponse } from '@tony/shared';
import { fmtDaysLeft, fmtDeviation, fmtPct } from '../../../lib/format';
import type { PaintMode } from '../../tracking/use-tracking-url';
import { sortedZones, zoneColor } from '../zone-colors';
import styles from '../hud.module.css';

interface Props {
  overview: OverviewResponse;
  paint: PaintMode;
  selectedZone: string | null;
  onSelectZone(code: string): void;
  className?: string;
}

const R = 36;
const C = 2 * Math.PI * R;

function Ring({ percent }: { percent: number | null }) {
  const text = fmtPct(percent);
  return (
    <div className={styles.ring} role="img" aria-label={`Progresso geral ${text}`}>
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="42" cy="42" r={R} stroke="var(--line)" strokeWidth="6" fill="none" />
        {percent !== null && (
          <circle
            cx="42"
            cy="42"
            r={R}
            stroke="var(--lime)"
            strokeWidth="6"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${(C * Math.min(100, Math.max(0, percent))) / 100} ${C}`}
          />
        )}
      </svg>
      <div className={styles.ringValue} aria-hidden="true">
        {text}
      </div>
    </div>
  );
}

/** Topo-esquerda do HUD: projeto, % geral, fase, entrega e a lista de zonas (clique seleciona). */
export function SummaryPanel({ overview, paint, selectedZone, onSelectZone, className }: Props) {
  const { project, kpis } = overview;
  const { delivery } = kpis;
  const deliveryText = [
    `Entrega ${delivery.forecast ? formatBR(delivery.forecast) : '—'}`,
    fmtDaysLeft(delivery.daysLeft),
    delivery.deviationDays === null ? null : `${fmtDeviation(delivery.deviationDays)} vs. contrato`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section aria-label="Resumo do projeto" className={[styles.hud, styles.tl, className].filter(Boolean).join(' ')}>
      <div className={styles.label}>{`${project.city}/${project.state} · Projeto ${project.code}`}</div>
      <div className={styles.projName}>{project.name}</div>
      <div className={styles.ringRow}>
        <Ring percent={kpis.progress.percent} />
        <div>
          <div className={styles.label}>Etapa atual</div>
          <div className={styles.phase}>{project.statusLabel}</div>
          <p className={styles.muted}>{deliveryText}</p>
        </div>
      </div>
      <div className={styles.divider} />
      <div className={styles.label} id="hud-zones">
        Zonas da usina
      </div>
      {overview.zones.length === 0 ? (
        <p className={styles.muted}>Nenhuma zona cadastrada.</p>
      ) : (
        <ul className={styles.zones} aria-labelledby="hud-zones">
          {sortedZones(overview.zones).map((z, i) => (
            <li key={z.id}>
              <button
                type="button"
                className={styles.zone}
                aria-pressed={selectedZone === z.code}
                style={paint === 'zona' ? { ['--c' as string]: zoneColor(i) } : undefined}
                onClick={() => onSelectZone(z.code)}
              >
                <span className={styles.dot} aria-hidden="true" />
                <span className={styles.code}>{z.code}</span>
                <span>{z.name}</span>
                <span className={styles.zoneBar} aria-hidden="true">
                  {z.percent !== null && <i style={{ width: `${Math.min(100, Math.max(0, z.percent))}%` }} />}
                </span>
                <span className={styles.pct}>{fmtPct(z.percent)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
