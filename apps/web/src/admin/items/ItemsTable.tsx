import { formatBR, type OverviewItem } from '@tony/shared';
import { fmtPct, fmtRelative } from '../../lib/format';
import { SituationBadge } from '../../ui/SituationBadge';
import type { ZoneGroup } from './ItemsTab';
import styles from './items.module.css';

interface Props {
  groups: ZoneGroup[];
  selectedId: string | null;
  onOpen(itemId: string): void;
}

export function ProgressBar({ percent }: { percent: number | null }) {
  return (
    <span className={styles.progress}>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ width: `${percent ?? 0}%` }} />
      </span>
      <span>{fmtPct(percent)}</span>
    </span>
  );
}

export function ItemsTable({ groups, selectedId, onOpen }: Props) {
  const now = new Date();
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Tag</th>
          <th>Item</th>
          <th>Etapa atual</th>
          <th>Progresso</th>
          <th>Previsão</th>
          <th>Situação</th>
          <th>Última alteração</th>
        </tr>
      </thead>
      {groups.map(({ zone, items }) => {
        const headId = `zona-${zone.id}`;
        return (
          <tbody key={zone.id} aria-labelledby={headId}>
            <tr className={styles.zoneRow}>
              <th colSpan={7} scope="rowgroup">
                <span id={headId}>{`${zone.code} · ${zone.name}`}</span> <span>{fmtPct(zone.percent)}</span>
              </th>
            </tr>
            {items.map((item) => (
              <ItemRow key={item.id} item={item} now={now} selected={item.id === selectedId} onOpen={onOpen} />
            ))}
          </tbody>
        );
      })}
    </table>
  );
}

function ItemRow({ item, now, selected, onOpen }: { item: OverviewItem; now: Date; selected: boolean; onOpen(id: string): void }) {
  return (
    <tr
      tabIndex={0}
      className={styles.itemRow}
      aria-current={selected ? 'true' : undefined}
      onClick={() => onOpen(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpen(item.id);
        }
      }}
    >
      <td className={styles.tag}>{item.tag}</td>
      <td>{item.name}</td>
      <td>{item.currentStageName ?? '—'}</td>
      <td>
        <ProgressBar percent={item.percent} />
      </td>
      <td>{item.forecastEnd ? formatBR(item.forecastEnd) : '—'}</td>
      <td>
        <SituationBadge situation={item.situation} />
      </td>
      <td className={styles.muted}>{item.updatedAt ? fmtRelative(item.updatedAt, now) : '—'}</td>
    </tr>
  );
}
