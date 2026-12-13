import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, useRoutes, type RouteObject } from 'react-router';
import { ForgotPassword } from './auth/pages/ForgotPassword';
import { Login } from './auth/pages/Login';
import { SetPassword } from './auth/pages/SetPassword';
import { homeFor, RequireRole, useMe } from './auth/session';
import { ClientLayout } from './client/ClientLayout';
import { ProjectPicker } from './client/ProjectPicker';
import { TrackingPage } from './client/tracking/TrackingPage';
import { PhotosPage } from './client/photos/PhotosPage';
import { DocumentsPage } from './client/documents/DocumentsPage';
import { NotFoundPage, RootError } from './ui/RouteStatus';

function Home() {
  const { user, isLoading } = useMe();
  if (isLoading) return <p role="status">Carregando…</p>;
  return <Navigate to={user ? homeFor(user) : '/entrar'} replace />;
}

const loading = <p role="status">Carregando…</p>;

/** O painel da fábrica é um pedaço à parte: o cliente nunca baixa esse código. */
const loadAdmin = () => import('./admin/routes').then((m) => ({ Component: m.AdminRoutes }));

export const routes: RouteObject[] = [
  {
    // Rota raiz sem caminho: erro inesperado em qualquer tela cai aqui; caminho desconhecido, no `*`.
    errorElement: <RootError />,
    // Enquanto o pedaço do painel carrega na primeira navegação.
    hydrateFallbackElement: loading,
    children: [
      { path: '/', element: <Home /> },
      { path: '/entrar', element: <Login /> },
      { path: '/recuperar-senha', element: <ForgotPassword /> },
      { path: '/criar-senha', element: <SetPassword mode="invite" /> },
      { path: '/redefinir-senha', element: <SetPassword mode="reset" /> },
      {
        // A fábrica também pode ver a tela do cliente.
        path: '/p',
        element: <RequireRole roles={['client', 'leader', 'admin']} />,
        children: [
          { index: true, element: <ProjectPicker /> },
          {
            path: ':codigo',
            element: <ClientLayout />,
            children: [
              { index: true, element: <TrackingPage /> },
              { path: 'fotos', element: <PhotosPage /> },
              { path: 'documentos', element: <DocumentsPage /> },
            ],
          },
        ],
      },
      {
        path: '/admin',
        element: <RequireRole roles={['admin', 'leader']} />,
        children: [{ path: '*', lazy: loadAdmin }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

/** `useRoutes` ignora `lazy`: para ele, cada rota sob demanda vira um `React.lazy` dentro de `Suspense`. */
function withLazyElements(list: RouteObject[]): RouteObject[] {
  return list.map((r) => {
    const children = r.children ? withLazyElements(r.children) : undefined;
    if (typeof r.lazy !== 'function') return { ...r, children } as RouteObject;
    const load = r.lazy as () => Promise<{ Component?: React.ComponentType | null }>;
    const Component = lazy(async () => {
      const { Component: C } = await load();
      if (!C) throw new Error('Rota sob demanda sem Component');
      return { default: C };
    });
    return {
      ...r,
      lazy: undefined,
      children,
      element: (
        <Suspense fallback={loading}>
          <Component />
        </Suspense>
      ),
    } as RouteObject;
  });
}

const routesForUseRoutes = withLazyElements(routes);

/** Para testes: a mesma árvore dentro de um MemoryRouter. */
export function AppRoutes() {
  return useRoutes(routesForUseRoutes);
}

export const router = createBrowserRouter(routes);
