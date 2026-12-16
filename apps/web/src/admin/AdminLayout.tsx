import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import type { Role } from '@tony/shared';
import { useLogout, useMe } from '../auth/session';
import { useIsMobile } from '../lib/use-media';
import { Button } from '../ui/Button';
import vireoWordmark from '../assets/vireo-wordmark-white.svg';
import styles from './admin.module.css';

const NAV: { to: string; label: string; roles: Role[] }[] = [
  { to: '/admin/projetos', label: 'Projetos', roles: ['admin', 'leader'] },
  { to: '/admin/clientes', label: 'Clientes', roles: ['admin'] },
  { to: '/admin/usuarios', label: 'Usuários', roles: ['admin'] },
  { to: '/admin/modelos-3d', label: 'Modelos 3D', roles: ['admin'] },
  { to: '/admin/modelos-de-projeto', label: 'Modelos de projeto', roles: ['admin'] },
];

const ROLE_LABEL: Partial<Record<Role, string>> = { admin: 'Administrador', leader: 'Líder de montagem' };

function Brand() {
  return (
    <div className={styles.brand}>
      <img src={vireoWordmark} alt="Vireo" height={22} />
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useMe();
  const logout = useLogout();
  if (!user) return null;
  return (
    <>
      <nav aria-label="Menu principal" className={styles.nav}>
        {NAV.filter((n) => n.roles.includes(user.role)).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            onClick={onNavigate}
            className={({ isActive }) => (isActive ? `${styles.navLink} ${styles.navActive}` : styles.navLink)}
          >
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className={styles.me}>
        <strong>{user.name}</strong>
        <span>{ROLE_LABEL[user.role]}</span>
        <Button variant="ghost" onClick={() => logout.mutate()} disabled={logout.isPending}>
          Sair
        </Button>
      </div>
    </>
  );
}

export function AdminLayout() {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className={styles.shell}>
      {isMobile ? (
        <div>
          <div className={styles.topbar}>
            <Brand />
            <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              Menu
            </Button>
          </div>
          {open && (
            <aside className={styles.sidebar}>
              <Navigation onNavigate={() => setOpen(false)} />
            </aside>
          )}
        </div>
      ) : (
        <aside className={styles.sidebar}>
          <Brand />
          <Navigation />
        </aside>
      )}
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
