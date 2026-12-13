import { createBrowserRouter, Navigate, useRoutes, type RouteObject } from 'react-router';
import { ForgotPassword } from './auth/pages/ForgotPassword';
import { Login } from './auth/pages/Login';
import { SetPassword } from './auth/pages/SetPassword';
import { homeFor, RequireRole, useMe } from './auth/session';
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
    // Task 4 acrescenta aqui o layout e as telas de /admin/*.
    path: '/admin',
    element: <RequireRole roles={['admin', 'leader']} />,
    children: [{ path: 'projetos', element: <h1>Projetos</h1> }],
  },
];

/** Para testes: a mesma árvore dentro de um MemoryRouter. */
export function AppRoutes() {
  return useRoutes(routes);
}

export const router = createBrowserRouter(routes);
