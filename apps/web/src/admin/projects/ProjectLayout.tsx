import { useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useOutletContext, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PROJECT_STATUS_LABEL,
  type ProjectDetailResponse,
  type ProjectOut,
  type ProjectUpdate,
  type Role,
  type ZoneOut,
} from '@tony/shared';
import { NoAccess } from '../../auth/NoAccess';
import { useMe } from '../../auth/session';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { useProjectStream } from '../../lib/realtime';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Tabs } from '../../ui/Tabs';
import { StaleNotice } from '../../ui/StaleNotice';
import { useToast } from '../../ui/Toast';
import { AccessTab } from '../access/AccessTab';
import { DocumentsTab } from '../documents/DocumentsTab';
import { PhotosTab } from '../photos/PhotosTab';
import { ItemsTab } from '../items/ItemsTab';
import { MilestonesTab } from '../milestones/MilestonesTab';
import { PlanningTab } from '../planning/PlanningTab';
import { ReportButton } from '../../report/ReportButton';
import { DeleteProjectDialog } from './DeleteProjectDialog';
import { ProjectForm } from './ProjectForm';
import styles from '../admin.module.css';

export type TabSlug = 'itens' | 'planejamento' | 'marcos' | 'fotos' | 'documentos' | 'acesso';

export const PROJECT_TABS: { slug: TabSlug; label: string; roles: Role[] }[] = [
  { slug: 'itens', label: 'Itens e progresso', roles: ['admin', 'leader'] },
  { slug: 'planejamento', label: 'Planejamento', roles: ['admin'] },
  { slug: 'marcos', label: 'Marcos', roles: ['admin', 'leader'] },
  { slug: 'fotos', label: 'Fotos', roles: ['admin', 'leader'] },
  { slug: 'documentos', label: 'Documentos', roles: ['admin', 'leader'] },
  { slug: 'acesso', label: 'Acesso do cliente', roles: ['admin'] },
  // A aba "Modelo 3D" volta na Fase 2.
];

export interface ProjectContext {
  project: ProjectOut;
  zones: ZoneOut[];
  leaders: ProjectDetailResponse['leaders'];
  accessOrgs: ProjectDetailResponse['accessOrgs'];
  canAdmin: boolean;
}

/** Para as abas: os dados do projeto que o layout já carregou. */
export function useProjectContext(): ProjectContext {
  return useOutletContext<ProjectContext>();
}

const TAB_ELEMENTS: Record<TabSlug, ReactNode> = {
  itens: <ItemsTab />,
  planejamento: <PlanningTab />,
  marcos: <MilestonesTab />,
  documentos: <DocumentsTab />,
  fotos: <PhotosTab />,
  acesso: <AccessTab />,
};

/** Aba da URL: inexistente ou fora do papel → sem acesso. */
export function ProjectTab() {
  const { aba } = useParams();
  const { user } = useMe();
  const tab = PROJECT_TABS.find((t) => t.slug === aba);
  if (!tab || !user || !tab.roles.includes(user.role)) return <NoAccess />;
  return <div className={styles.tabBody}>{TAB_ELEMENTS[tab.slug]}</div>;
}

export function ProjectIndexRedirect() {
  return <Navigate to="itens" replace />;
}

export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const { user } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { connected } = useProjectStream(projectId);

  const q = useQuery({
    queryKey: qk.project(projectId),
    queryFn: () => api<ProjectDetailResponse>(`/api/projects/${projectId}`),
  });
  const update = useMutation({
    mutationFn: (body: ProjectUpdate) =>
      api<{ project: ProjectOut }>(`/api/projects/${projectId}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.project(projectId) }),
        qc.invalidateQueries({ queryKey: qk.projects }),
      ]);
      setEditing(false);
      toast.show({ text: 'Dados do projeto salvos.', durationMs: 4000 });
    },
  });

  if (q.isLoading) return <p role="status">Carregando…</p>;
  if (q.error instanceof ApiError && q.error.status === 404) {
    return (
      <div className={styles.notFound}>
        <p>Projeto não encontrado.</p>
        <Link to="/admin/projetos">Voltar para os projetos</Link>
      </div>
    );
  }
  // Mesmo com dados na tela, 404/403 numa atualização valem: o projeto sumiu ou o acesso saiu.
  if (q.error instanceof ApiError && q.error.status === 403) return <NoAccess />;
  if (q.error && !q.data) return <p role="alert">{q.error.message}</p>;
  if (!q.data || !user) return null;

  const { project, zones, leaders, accessOrgs } = q.data;
  const canAdmin = user.role === 'admin';
  const base = `/admin/projetos/${projectId}`;
  const visible = PROJECT_TABS.filter((t) => t.roles.includes(user.role));
  const context: ProjectContext = { project, zones, leaders, accessOrgs, canAdmin };

  return (
    <>
      <header className={styles.projectHead}>
        <h1>{`UTM · ${project.name} · Projeto ${project.code}`}</h1>
        <div className={styles.projectMeta}>
          <span>{`${project.city}/${project.state}`}</span>
          <Badge>{PROJECT_STATUS_LABEL[project.status]}</Badge>
          {!connected && (
            <span role="status" className={styles.reconnecting}>
              Reconectando…
            </span>
          )}
        </div>
      </header>
      {q.error && <StaleNotice />}
      <div className={styles.projectActions}>
        {canAdmin && (
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Editar dados
          </Button>
        )}
        {canAdmin && (
          <Button variant="ghost" onClick={() => setDeleting(true)}>
            Excluir projeto
          </Button>
        )}
        <ReportButton projectId={projectId} />
        <a className={styles.linkButton} href={`/p/${project.code}`} target="_blank" rel="noopener noreferrer">
          Ver tela do cliente ↗
        </a>
      </div>
      <Tabs label="Abas do projeto" items={visible.map((t) => ({ to: `${base}/${t.slug}`, label: t.label }))} />
      <Outlet context={context} />

      {editing && (
        <Dialog title="Editar dados" onClose={() => setEditing(false)}>
          <ProjectForm
            initial={project}
            submitLabel="Salvar"
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              await update.mutateAsync(values);
            }}
          />
        </Dialog>
      )}
      {deleting && <DeleteProjectDialog project={project} onClose={() => setDeleting(false)} />}
    </>
  );
}
