import { VISUAL_LABEL, type OverviewResponse, type VisualState } from '@tony/shared';
import type { PaintMode } from '../../tracking/use-tracking-url';
import { CONTEXT_COLOR, LIME, STATUS_COLOR } from '../holo-visual';
import { sortedZones, zoneColor } from '../zone-colors';
import styles from '../hud.module.css';

const STATES: VisualState[] = ['outline', 'translucent', 'assembling', 'assembled', 'tested'];

interface Row {
  key: string;
  swatch: VisualState | 'zone' | 'context';
  color: string;
  label: string;
}

/** Baixo-esquerda do HUD: o que cada cor/traço quer dizer na pintura atual. */
export function Legend({ paint, zones }: { paint: PaintMode; zones: OverviewResponse['zones'] }) {
  const rows: Row[] =
    paint === 'zona'
      ? sortedZones(zones).map((z, i) => ({ key: z.id, swatch: 'zone', color: zoneColor(i), label: `${z.code} · ${z.name}` }))
      : STATES.map((s) => ({ key: s, swatch: s, color: paint === 'status' ? STATUS_COLOR[s] : LIME, label: VISUAL_LABEL[s] }));
  rows.push({ key: 'context', swatch: 'context', color: CONTEXT_COLOR, label: 'Peça sem acompanhamento' });
  return (
    <section aria-label="Legenda" className={`${styles.hud} ${styles.bl}`}>
      <div className={styles.label}>{paint === 'zona' ? 'Zonas' : 'Situação de cada peça'}</div>
      <ul className={styles.legend}>
        {rows.map((r) => (
          <li key={r.key}>
            <span className={styles.sw} data-swatch={r.swatch} style={{ ['--sc' as string]: r.color }} aria-hidden="true" />
            {r.label}
          </li>
        ))}
      </ul>
    </section>
  );
}
