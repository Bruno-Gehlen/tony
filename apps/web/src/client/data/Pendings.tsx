import { formatBR, type OverviewResponse } from '@tony/shared';
import { Badge } from '../../ui/Badge';
import styles from '../client.module.css';

type Pending = OverviewResponse['pendings'][number];

interface PendingState {
  icon: string;
  label: string;
  tone: 'neutral' | 'ok' | 'warn' | 'bad';
}

function stateOf(p: Pending): PendingState {
  if (p.status === 'done') return { icon: '✓', label: 'Concluída', tone: 'ok' };
  if (p.overdue) return { icon: '▲', label: 'Vencida', tone: 'bad' };
  if (p.dueSoon) return { icon: '!', label: 'Vence em breve', tone: 'warn' };
  return { icon: '○', label: 'Aberta', tone: 'neutral' };
}

/** Pendências do cliente (§6.2 item 9): as abertas primeiro, por prazo; depois as concluídas. */
export function Pendings({ pendings }: { pendings: Pending[] }) {
  if (pendings.length === 0) return <p className={styles.empty}>Nenhuma pendência do cliente.</p>;
  const sorted = [...pendings].sort(
    (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.dueDate.localeCompare(b.dueDate),
  );
  return (
    <ul className={styles.pendings}>
      {sorted.map((p) => {
        const s = stateOf(p);
        return (
          <li key={p.id} className={styles.pending}>
            <div className={styles.pendingMain}>
              <h3 className={styles.pendingTitle}>{p.title}</h3>
              <small>Responsável: {p.owner}</small>
            </div>
            <div className={styles.pendingSide}>
              <span className={styles.pendingDate}>prazo {formatBR(p.dueDate)}</span>
              <Badge tone={s.tone}>
                <span aria-hidden="true">{s.icon}&nbsp;</span>
                {s.label}
              </Badge>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
