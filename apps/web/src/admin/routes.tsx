import { Navigate, useRoutes, type RouteObject } from 'react-router';
import { RequireRole } from '../auth/session';
import { NotFoundPage } from '../ui/RouteStatus';
import { AdminLayout } from './AdminLayout';
import { PHASE_2_TEXT, PHASE_3_TEXT, Placeholder } from './Placeholder';
import { ProjectIndexRedirect, ProjectLayout, ProjectTab } from './projects/ProjectLayout';
import { ProjectsPage } from './projects/ProjectsPage';
import { OrgsPage } from './orgs/OrgsPage';
import { UsersPage } from './users/UsersPage';

/** As rotas do painel da fábrica, relativas a `/admin`. Carregadas sob demanda pelo roteador. */
export const adminRoutes: RouteObject[] = [
  {
    element: <AdminLayout />,
    children: [
      { index: true, element: <Navigate to="projetos" replace /> },
      { path: 'projetos', element: <ProjectsPage /> },
      {
        path: 'projetos/:projectId',
        element: <ProjectLayout />,
        children: [
          { index: true, element: <ProjectIndexRedirect /> },
          { path: ':aba', element: <ProjectTab /> },
        ],
      },
      {
        // Só o administrador.
        element: <RequireRole roles={['admin']} />,
        children: [
          { path: 'clientes', element: <OrgsPage /> },
          { path: 'usuarios', element: <UsersPage /> },
          { path: 'modelos-3d', element: <Placeholder title="Modelos 3D" text={PHASE_2_TEXT} /> },
          { path: 'modelos-de-projeto', element: <Placeholder title="Modelos de projeto" text={PHASE_3_TEXT} /> },
        ],
      },
    ],
  },
  // Rotas descendentes não caem no `*` da raiz: o "não encontrado" do painel fica aqui.
  { path: '*', element: <NotFoundPage /> },
];

/** O painel inteiro, montado sob `/admin/*`. */
export function AdminRoutes() {
  return useRoutes(adminRoutes);
}
