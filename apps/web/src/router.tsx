import { createBrowserRouter, Navigate, useRoutes, type RouteObject } from 'react-router';
import { ForgotPassword } from './auth/pages/ForgotPassword';
import { Login } from './auth/pages/Login';
import { SetPassword } from './auth/pages/SetPassword';
import { homeFor, RequireRole, useMe } from './auth/session';
import { AdminLayout } from './admin/AdminLayout';
import { PHASE_2_TEXT, PHASE_3_TEXT, Placeholder } from './admin/Placeholder';
import { ProjectIndexRedirect, ProjectLayout, ProjectTab } from './admin/projects/ProjectLayout';
import { ProjectsPage } from './admin/projects/ProjectsPage';
import { ClientPlaceholder } from './client/ClientPlaceholder';

function Home() {
  const { user, isLoading } = useMe();
  if (isLoading) return <p role="status">Carregando…</p>;
  return <Navigate to={user ? homeFor(user) : '/entrar'} replace />;
}

export const routes: RouteObject[] = [
  { path: '/', element: <Home /> },
  { path: '/entrar', element: <Login /> },
  { path: '/recuperar-senha', element: <ForgotPassword /> },
  { path: '/criar-senha', element: <SetPassword mode="invite" /> },
  { path: '/redefinir-senha', element: <SetPassword mode="reset" /> },
  {
    path: '/p',
    element: <RequireRole roles={['client', 'leader', 'admin']} />,
    children: [{ index: true, element: <ClientPlaceholder /> }],
  },
  {
    path: '/admin',
    element: <RequireRole roles={['admin', 'leader']} />,
    children: [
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
            // Só o administrador; as telas reais chegam na Tarefa 5.
            element: <RequireRole roles={['admin']} />,
            children: [
              { path: 'clientes', element: <Placeholder title="Clientes" text="Em construção." /> },
              { path: 'usuarios', element: <Placeholder title="Usuários" text="Em construção." /> },
              { path: 'modelos-3d', element: <Placeholder title="Modelos 3D" text={PHASE_2_TEXT} /> },
              { path: 'modelos-de-projeto', element: <Placeholder title="Modelos de projeto" text={PHASE_3_TEXT} /> },
            ],
          },
        ],
      },
    ],
  },
];

/** Para testes: a mesma árvore dentro de um MemoryRouter. */
export function AppRoutes() {
  return useRoutes(routes);
}

export const router = createBrowserRouter(routes);
