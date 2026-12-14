import type { OverviewItem } from '@tony/shared';
import { fmtDeviation, fmtPct } from '../../lib/format';
import { SituationBadge } from '../../ui/SituationBadge';
import styles from '../client.module.css';

/** Bolinhas da etapa atual: uma por etapa, cheia = 100%, meia = em andamento, vazia = 0. */
export function StageDots({ item }: { item: OverviewItem }) {
  const stages = [...item.stages].sort((a, b) => a.position - b.position);
  return (
    <span className={styles.stageCell}>
      <span className={styles.dots} aria-hidden="true">
        {stages.map((s) => (
          <i key={s.id} data-dot={s.percent >= 100 ? 'full' : s.percent > 0 ? 'half' : 'empty'} />
        ))}
      </span>
      <span>{item.currentStageName ?? '—'}</span>
    </span>
  );
}

/** Minibarra + %; sem % a barra não é desenhada. */
export function MiniBar({ percent }: { percent: number | null }) {
  return (
    <span className={styles.meter}>
      <span className={styles.meterTrack} aria-hidden="true">
        {percent !== null && <i style={{ width: `${percent}%` }} />}
      </span>
      <span>{fmtPct(percent)}</span>
    </span>
  );
}

/** Situação com ícone + rótulo e, quando atrasado em dias, "+n d". */
export function SituationCell({ item }: { item: OverviewItem }) {
  return (
    <span className={styles.situationCell}>
      <SituationBadge situation={item.situation} />
      {item.deviationDays !== null && item.deviationDays > 0 && <small> · {fmtDeviation(item.deviationDays)}</small>}
    </span>
  );
}
