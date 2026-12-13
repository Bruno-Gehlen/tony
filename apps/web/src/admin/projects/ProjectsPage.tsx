import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PROJECT_STATUS_LABEL, type ProjectListResponse, type ProjectOut } from '@tony/shared';
import { useMe } from '../../auth/session';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { useIsMobile } from '../../lib/use-media';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { ProjectForm } from './ProjectForm';
import styles from '../admin.module.css';

export function ProjectsPage() {
  const { user } = useMe();
  const isAdmin = user?.role === 'admin';
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);

  const list = useQuery({ queryKey: qk.projects, queryFn: () => api<ProjectListResponse>('/api/projects') });
  const create = useMutation({
    mutationFn: (body: unknown) => api<{ project: ProjectOut }>('/api/projects', { method: 'POST', body }),
    onSuccess: async ({ project }) => {
      await qc.invalidateQueries({ queryKey: qk.projects });
      setCreating(false);
      void navigate(`/admin/projetos/${project.id}/itens`);
    },
  });

  const projects = list.data?.projects ?? [];
  const newButton = isAdmin ? <Button onClick={() => setCreating(true)}>Novo projeto</Button> : null;

  return (
    <>
      <div className={styles.pageHead}>
        <h1>Projetos</h1>
        {projects.length > 0 && newButton}
      </div>

      {list.isLoading && <p role="status">Carregando…</p>}
      {list.error && <p role="alert">{list.error.message}</p>}

      {list.data && projects.length === 0 && (
        <EmptyState text={isAdmin ? 'Nenhum projeto ainda.' : 'Você ainda não foi designado para nenhum projeto.'}>
          {newButton}
        </EmptyState>
      )}

      {projects.length > 0 &&
        (isMobile ? (
          <div className={styles.cards}>
            {projects.map((p) => (
              <Link key={p.id} to={`/admin/projetos/${p.id}/itens`} className={styles.cardLink}>
                <span className={styles.cardTop}>
                  <span className={styles.mono}>{p.code}</span>
                  <Badge>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                </span>
                <strong>{p.name}</strong>
                <span>{`${p.city}/${p.state}`}</span>
              </Link>
            ))}
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Código</th>
                <th>Nome</th>
                <th>Cidade/UF</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td className={styles.mono}>{p.code}</td>
                  <td>
                    <Link to={`/admin/projetos/${p.id}/itens`}>{p.name}</Link>
                  </td>
                  <td>{`${p.city}/${p.state}`}</td>
                  <td>
                    <Badge>{PROJECT_STATUS_LABEL[p.status]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}

      {creating && (
        <Dialog title="Novo projeto" onClose={() => setCreating(false)}>
          <ProjectForm
            submitLabel="Criar projeto"
            onCancel={() => setCreating(false)}
            onSubmit={async ({ showDemoModel: _ignored, ...body }) => {
              await create.mutateAsync(body);
            }}
          />
        </Dialog>
      )}
    </>
  );
}
