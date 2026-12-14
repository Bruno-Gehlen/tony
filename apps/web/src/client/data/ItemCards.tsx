import { formatBR, type OverviewItem, type OverviewResponse } from '@tony/shared';
import { fmtRelative } from '../../lib/format';
import { MiniBar, SituationCell, StageDots } from './item-cells';
import styles from '../client.module.css';

type Zone = OverviewResponse['zones'][number];

interface Props {
  /** Já filtrados e ordenados pela `ItemsTable`. */
  items: OverviewItem[];
  zones: Map<string, Zone>;
  highlightTag: string | null;
  onOpen(item: OverviewItem): void;
  /** Tags de itens sem peça no modelo 3D. */
  withoutNode: ReadonlySet<string>;
}

/** Celular: a tabela de itens vira cartões, com os mesmos filtros (ficam na `ItemsTable`). */
export function ItemCards({ items, zones, highlightTag, onOpen, withoutNode }: Props) {
  if (items.length === 0) return <p className={styles.empty}>Nenhum item com esses filtros.</p>;
  const now = new Date();
  return (
    <ul className={styles.itemCards} aria-label="Itens da usina">
      {items.map((item) => {
        const zone = zones.get(item.zoneId);
        const highlighted = item.tag === highlightTag;
        return (
          <li key={item.id}>
            <button
              type="button"
              data-tag={item.tag}
              className={highlighted ? `${styles.itemCard} ${styles.rowHighlight}` : styles.itemCard}
              aria-current={highlighted || undefined}
              onClick={() => onOpen(item)}
            >
              <span className={styles.itemCardTop}>
                <strong>
                  <span className={styles.tagCell}>{item.tag}</span> {item.name}
                </strong>
                <SituationCell item={item} />
              </span>
              <span className={styles.mutedCell}>{zone ? `${zone.code} · ${zone.name}` : '—'}</span>
              <StageDots item={item} />
              <MiniBar percent={item.percent} />
              <span className={styles.mutedCell}>
                término {item.forecastEnd ? formatBR(item.forecastEnd) : '—'} · atualizado{' '}
                {item.updatedAt ? fmtRelative(item.updatedAt, now) : '—'}
              </span>
              {withoutNode.has(item.tag) && <span className={styles.noNode}>sem peça no modelo 3D</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
