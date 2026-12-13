import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../src/lib/query-client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { SessionUser } from '@tony/shared';
import { ToastProvider } from '../src/ui/Toast';
import { qk } from '../src/lib/query-keys';
import { routes } from '../src/router';

export interface RenderOptions {
  route?: string;
  /** `undefined` ou `null`: ninguém logado. */
  user?: SessionUser | null;
}

export function renderWithProviders(ui: ReactElement, { route = '/', user = null }: RenderOptions = {}) {
  const queryClient = createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (user) queryClient.setQueryData(qk.me, { user });
  // Roteador de dados com uma rota curinga: `useBlocker` funciona também nas árvores montadas com <AppRoutes />.
  const router = createMemoryRouter([{ path: '*', element: ui }], { initialEntries: [route] });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient, router };
}

/** Roteador de dados (necessário para `useBlocker`): a árvore real de rotas em memória. */
export function renderWithDataRouter(
  { route = '/', user = null }: RenderOptions = {},
) {
  const queryClient = createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (user) queryClient.setQueryData(qk.me, { user });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient, router };
}
