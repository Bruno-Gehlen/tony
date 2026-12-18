import { VISUAL_LABEL, type OverviewResponse, type VisualState } from '@tony/shared';
import type { PaintMode } from '../../tracking/use-tracking-url';
import { PROJECT_COLORS } from '@tony/demo-model';
import { CONTEXT_COLOR, LIME, STATUS_COLOR } from '../holo-visual';
import { sortedZones, zoneColor } from '../zone-colors';
import styles from '../hud.module.css';

/** Legenda do modo "Projeto": as cores das renderizações da fábrica. */
const PROJECT_ROWS: { key: string; color: string; label: string }[] = [
  { key: 'lona', color: PROJECT_COLORS.lona, label: 'Esteiras' },
  { key: 'aco', color: PROJECT_COLORS.aco, label: 'Estrutura e classificadores' },
  { key: 'bege', color: PROJECT_COLORS.bege, label: 'Plataforma secundária' },
  { key: 'azul', color: PROJECT_COLORS.azul, label: 'Overbands e ciclones' },
  { key: 'laranja', color: PROJECT_COLORS.laranja, label: 'Prensas' },
  { key: 'amarelo', color: PROJECT_COLORS.amarelo, label: 'Motores e máquinas' },
];

const STATES: VisualState[] = ['outline', 'translucent', 'assembling', 'assembled', 'tested'];

interface Row {
  key: string;
  swatch: VisualState | 'zone' | 'context';
  color: string;
  label: string;
}

/** Baixo-esquerda do HUD: o que cada cor/traço quer dizer na pintura atual. */
export function Legend({ paint, zones }: { paint: PaintMode; zones: OverviewResponse['zones'] }) {
  if (paint === 'projeto') {
    return (
      <section aria-label="Legenda" className={`${styles.hud} ${styles.bl}`}>
        <div className={styles.label}>Cores do projeto</div>
        <ul className={styles.legend}>
          {PROJECT_ROWS.map((r) => (
            <li key={r.key}>
              <span className={styles.sw} data-swatch="zone" style={{ ['--sc' as string]: r.color }} aria-hidden="true" />
              {r.label}
            </li>
          ))}
        </ul>
      </section>
    );
  }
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
