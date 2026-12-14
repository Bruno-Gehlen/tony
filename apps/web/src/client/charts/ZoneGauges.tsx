import type { OverviewResponse } from '@tony/shared';
import { fmtPct } from '../../lib/format';
import styles from '../client.module.css';

type Zone = OverviewResponse['zones'][number];

const clamp = (n: number) => Math.min(100, Math.max(0, n));

function sub(z: Zone): string {
  const count = `${z.itemCount} ${z.itemCount === 1 ? 'item' : 'itens'}`;
  if (z.itemCount > 0 && (z.percent === null || z.plannedPercent === null)) return `${count} · sem planejamento`;
  // Diferença entre os valores já arredondados, para bater com os percentuais que aparecem na tela.
  const behind =
    z.percent !== null && z.plannedPercent !== null ? Math.round(z.plannedPercent) - Math.round(z.percent) : 0;
  return behind >= 1 ? `${count} · ${behind} p.p. atrás` : `${count} · em dia`;
}

/** Progresso por zona (§6.2 item 5): barra do realizado e traço do planejado. */
export function ZoneGauges({ zones }: { zones: Zone[] }) {
  if (zones.length === 0) return <p className={styles.empty}>O projeto ainda não tem zonas.</p>;
  return (
    <ul className={styles.zoneList}>
      {zones.map((z) => {
        const text = sub(z);
        return (
          <li key={z.id} className={styles.zoneRow} title={`${z.code} · ${z.name}: ${text}`}>
            <div className={styles.zoneHead}>
              <span>{`${z.code} · ${z.name}`}</span>
              <strong>{fmtPct(z.percent)}</strong>
            </div>
            <div className={styles.gaugeTrack}>
              <div data-part="fill" className={styles.gaugeFill} style={{ width: `${z.percent === null ? 0 : clamp(z.percent)}%` }} />
              {z.plannedPercent !== null && (
                <div data-part="planned" className={styles.gaugePlan} style={{ left: `${clamp(z.plannedPercent)}%` }} />
              )}
            </div>
            <div className={styles.zoneSub}>{text}</div>
          </li>
        );
      })}
    </ul>
  );
}
