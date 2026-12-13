import { SituationBadge } from '../../ui/SituationBadge';
import type { ZoneGroup } from './ItemsTab';
import { ProgressBar } from './ItemsTable';
import styles from './items.module.css';

interface Props {
  groups: ZoneGroup[];
  onOpen(itemId: string): void;
}

/** Celular: cartões agrupados por zona. */
export function ItemCards({ groups, onOpen }: Props) {
  return (
    <div>
      {groups.map(({ zone, items }) => (
        <section key={zone.id} aria-label={`${zone.code} · ${zone.name}`}>
          <h3 className={styles.zoneHead}>
            <span>{`${zone.code} · ${zone.name}`}</span>
            <ProgressBar percent={zone.percent} />
          </h3>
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
