import { SituationBadge } from '../../ui/SituationBadge';
import type { OverviewZone, ZoneGroup } from './ItemsTab';
import { ZoneActions } from './ZoneActions';
import { ProgressBar } from './ItemsTable';
import styles from './items.module.css';

interface Props {
  groups: ZoneGroup[];
  onOpen(itemId: string): void;
  onEditZone?(zone: OverviewZone): void;
  onDeleteZone?(zone: OverviewZone): void;
}

/** Celular: cartões agrupados por zona. */
export function ItemCards({ groups, onOpen, onEditZone, onDeleteZone }: Props) {
  return (
    <div>
      {groups.map(({ zone, items }) => (
        <section key={zone.id} aria-label={`${zone.code} · ${zone.name}`}>
          <h3 className={styles.zoneHead}>
            <span>{`${zone.code} · ${zone.name}`}</span>
            <ProgressBar percent={zone.percent} />
          </h3>
          {onEditZone && onDeleteZone && <ZoneActions zone={zone} onEdit={onEditZone} onDelete={onDeleteZone} />}
          <div className={styles.cards}>
            {items.map((item) => (
              <button key={item.id} type="button" className={styles.card} onClick={() => onOpen(item.id)}>
                <span className={styles.cardTop}>
                  <strong>
                    <span className={styles.tag}>{item.tag}</span> {item.name}
                  </strong>
                  <SituationBadge situation={item.situation} />
                </span>
                <ProgressBar percent={item.percent} />
                <span className={styles.muted}>{item.currentStageName ?? '—'}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
