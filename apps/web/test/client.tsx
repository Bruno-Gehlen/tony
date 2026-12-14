import type { CurveResponse, OverviewResponse, ProjectListResponse, SessionUser } from '@tony/shared';
import { renderWithDataRouter } from './render';
import { http, HttpResponse, server } from './msw';
import { clientUser, overviewFixture } from './fixtures';

export type ClientProjectListItem = ProjectListResponse['projects'][number];

/** O projeto do `overviewFixture` como aparece em `GET /api/projects`. */
export const projectListItem: ClientProjectListItem = {
  id: overviewFixture.project.id,
  code: overviewFixture.project.code,
  name: overviewFixture.project.name,
  city: overviewFixture.project.city,
  state: overviewFixture.project.state,
  status: overviewFixture.project.status,
};

export const curveFixture: CurveResponse = { points: [], today: '2026-12-13', contractDelivery: '2027-03-15' };

export interface RenderClientOptions {
  /** Padrão: `clientUser`. */
  user?: SessionUser;
  /** Resposta de `GET /api/projects/:id/overview`; uma função recebe o id do projeto. Padrão: `overviewFixture`. */
  overview?: OverviewResponse | ((projectId: string) => OverviewResponse);
  /** Resposta de `GET /api/projects`. Padrão: só o projeto do `overviewFixture`. */
  projects?: ClientProjectListItem[];
}

/**
 * Monta a árvore real de rotas em `route` com o que a tela do cliente consome respondido no MSW:
 * sessão, `projects`, `overview`, `curve`, `feed`, `photos` e `documents`. O stream usa o
 * `FakeEventSource` global de `test/setup.ts`, que não emite nada sozinho.
 * Testes sobrescrevem qualquer resposta com `server.use(...)` depois de chamar.
 */
export function renderClient(route: string, { user = clientUser, overview = overviewFixture, projects = [projectListItem] }: RenderClientOptions = {}) {
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user })),
    http.get('/api/projects', () => HttpResponse.json({ projects })),
    http.get('/api/projects/:id/overview', ({ params }) =>
      HttpResponse.json(typeof overview === 'function' ? overview(String(params.id)) : overview),
    ),
    http.get('/api/projects/:id/curve', () => HttpResponse.json(curveFixture)),
    http.get('/api/projects/:id/feed', () => HttpResponse.json({ feed: [], nextBefore: null })),
    http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [], nextBefore: null })),
    http.get('/api/projects/:id/documents', () => HttpResponse.json({ documents: [] })),
  );
  return renderWithDataRouter({ route, user });
}
