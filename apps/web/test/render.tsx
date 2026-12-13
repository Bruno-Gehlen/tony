import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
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
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (user) queryClient.setQueryData(qk.me, { user });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}

/** Roteador de dados (necessário para `useBlocker`): a árvore real de rotas em memória. */
export function renderWithDataRouter(
  { route = '/', user = null }: RenderOptions = {},
) {
  const queryClient = new QueryClient({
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
