import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PROJECT_STATUS_LABEL, type ProjectListResponse } from '@tony/shared';
import { useLogout } from '../auth/session';
import { api, type ApiError } from '../lib/api';
import { qk } from '../lib/query-keys';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import styles from './client.module.css';
import vireoWordmark from '../assets/vireo-wordmark-white.svg';

export function useClientProjects() {
  return useQuery<ProjectListResponse, ApiError>({
    queryKey: qk.projects,
    queryFn: () => api<ProjectListResponse>('/api/projects'),
  });
}

export function Brand() {
  return (
    <div className={styles.brand}>
      <img src={vireoWordmark} alt="Vireo" height={22} />
    </div>
  );
}

/** `/p`: um projeto abre direto; dois ou mais viram uma lista. */
export function ProjectPicker() {
  const projects = useClientProjects();
  const logout = useLogout();
  const list = projects.data?.projects;

  if (list?.length === 1) return <Navigate to={`/p/${encodeURIComponent(list[0]!.code)}`} replace />;

  const sair = (
    <Button variant="ghost" onClick={() => logout.mutate()} disabled={logout.isPending}>
      Sair
    </Button>
  );

  let body;
  if (projects.isLoading) body = <p role="status">Carregando…</p>;
  else if (!list) {
    body = (
      <div className={styles.message}>
        <p role="alert">{projects.error?.message}</p>
        <Button onClick={() => void projects.refetch()}>Tentar de novo</Button>
      </div>
    );
  } else if (list.length === 0) {
    body = <EmptyState text="Nenhum projeto disponível para o seu acesso.">{sair}</EmptyState>;
  } else {
    body = (
      <>
        <h1 className={styles.pickerTitle}>Meus projetos</h1>
        <ul className={styles.pickerList}>
          {list.map((p) => (
            <li key={p.id}>
              <Link to={`/p/${encodeURIComponent(p.code)}`} className={styles.pickerCard}>
                <span className={styles.pickerCode}>{p.code}</span>
                <strong>{p.name}</strong>
                <span className={styles.muted}>{`${p.city}/${p.state}`}</span>
                <Badge>{PROJECT_STATUS_LABEL[p.status]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topRow}>
          <Brand />
          <div className={styles.spacer} />
          {list && list.length > 0 && sair}
        </div>
      </header>
      <main className={styles.main}>{body}</main>
    </div>
  );
}
