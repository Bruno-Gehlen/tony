import { NavLink } from 'react-router';
import styles from './ui.module.css';

export interface TabItem {
  to: string;
  label: string;
}

/** Abas que são rotas: a aba ativa vem da URL. */
export function Tabs({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label} className={styles.tabs}>
      {items.map((t) => (
        <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
