import type { OverviewZone } from './ItemsTab';
import styles from './items.module.css';

interface Props {
  zone: OverviewZone;
  onEdit(zone: OverviewZone): void;
  onDelete(zone: OverviewZone): void;
}

/** "Editar" e "Excluir" no cabeçalho da zona (só admin). */
export function ZoneActions({ zone, onEdit, onDelete }: Props) {
  const label = `${zone.code} · ${zone.name}`;
  return (
    <span className={styles.zoneActions}>
      <button type="button" aria-label={`Editar zona ${label}`} onClick={() => onEdit(zone)}>
        Editar
      </button>
      <button type="button" aria-label={`Excluir zona ${label}`} onClick={() => onDelete(zone)}>
        Excluir
      </button>
    </span>
  );
}
