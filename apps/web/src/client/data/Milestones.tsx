import { formatBR, type OverviewResponse } from '@tony/shared';
import styles from '../client.module.css';

type Milestone = OverviewResponse['milestones'][number];

const STATUS: Record<Milestone['status'], { icon: string; label: string }> = {
  done: { icon: '✓', label: 'Concluído' },
  on_track: { icon: '●', label: 'No prazo' },
  at_risk: { icon: '▲', label: 'Em risco' },
};

function dateText(m: Milestone): string {
  if (m.actualDate) return `realizado ${formatBR(m.actualDate)}`;
  return `previsto ${formatBR(m.forecastDate ?? m.plannedDate)}`;
}

/** Marcos do contrato, um por linha, na ordem de `position` (§6.2 item 4). */
export function Milestones({ milestones }: { milestones: Milestone[] }) {
  if (milestones.length === 0) return <p className={styles.empty}>Nenhum marco cadastrado.</p>;
  const sorted = [...milestones].sort((a, b) => a.position - b.position);
  return (
    <ul className={styles.milestones}>
      {sorted.map((m) => {
        const s = STATUS[m.status];
        return (
          <li key={m.id} className={styles.milestone} data-status={m.status}>
            <span className={styles.msStatus}>
              <span aria-hidden="true">{s.icon}</span> {s.label}
            </span>
            <span className={styles.msName}>
              {m.name}
              {m.note && <small>{m.note}</small>}
            </span>
            <span className={styles.msDate}>{dateText(m)}</span>
          </li>
        );
      })}
    </ul>
  );
}
