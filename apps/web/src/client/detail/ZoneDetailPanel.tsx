import type { OverviewItem, OverviewResponse } from '@tony/shared';
import { fmtPct } from '../../lib/format';
import { SituationBadge } from '../../ui/SituationBadge';
import styles from '../hologram/hud.module.css';

interface Props {
  zone: OverviewResponse['zones'][number];
  /** Itens desta zona, na ordem do projeto. */
  items: OverviewItem[];
  /** Ids de itens cuja tag não existe no modelo 3D (`scene.itemsWithoutNode`). */
  withoutNode: ReadonlySet<string>;
  onSelectItem(tag: string): void;
  onClose(): void;
}

/** Detalhe da zona no HUD: % da zona e a lista dos itens (clique abre o item). */
export function ZoneDetailPanel({ zone, items, withoutNode, onSelectItem, onClose }: Props) {
  const count = items.length === 1 ? '1 item' : `${items.length} itens`;
  return (
    <div className={styles.zonePanel}>
      <div className={styles.zoneHead}>
        <div>
          <div className={styles.label}>{`Zona ${zone.code}`}</div>
          <h2 className={styles.zoneTitle}>{zone.name}</h2>
          <div className={styles.label}>{count}</div>
        </div>
        <button type="button" className={styles.close} aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}>
          ×
        </button>
      </div>
      <div className={styles.bigPct}>
        <span className={styles.bigPctValue}>{fmtPct(zone.percent)}</span>
        <span className={styles.muted}>concluído na zona</span>
      </div>
      <div className={styles.bar} aria-hidden="true">
        {zone.percent !== null && <i style={{ width: `${Math.min(100, Math.max(0, zone.percent))}%` }} />}
      </div>
      <h3 className={`${styles.label} ${styles.sectionLabel}`} id={`zona-itens-${zone.id}`}>
        Itens desta zona
      </h3>
      {items.length === 0 ? (
        <p className={styles.muted}>Nenhum item nesta zona.</p>
      ) : (
        <ul className={styles.zoneItems} aria-labelledby={`zona-itens-${zone.id}`}>
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" className={styles.zoneItem} onClick={() => onSelectItem(i.tag)}>
                <span>
                  {i.name}
                  <span className={styles.zoneItemTag}>{i.tag}</span>
                  {withoutNode.has(i.id) && <span className={styles.noNode}>sem peça no modelo 3D</span>}
                </span>
                <SituationBadge situation={i.situation} />
                <span className={styles.pct}>{fmtPct(i.percent)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
