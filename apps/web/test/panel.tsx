import type { OverviewResponse, ProjectDetailResponse, SessionUser } from '@tony/shared';
import { renderWithProviders } from './render';
import { http, HttpResponse, server } from './msw';
import { itemDetailFixture, overviewFixture } from './fixtures';
import { AppRoutes } from '../src/router';

export const P = overviewFixture.project.id;
export const ITEM = itemDetailFixture.item.id;

export const projectDetail: ProjectDetailResponse = {
  project: {
    id: P,
    code: '0427',
    name: 'UTM Cliente Exemplo',
    city: 'Cidade Exemplo',
    state: 'SP',
    contractDate: '2026-06-02',
    contractDelivery: '2027-03-15',
    status: 'assembly',
    showDemoModel: true,
    signerName: null,
    signerRole: null,
    signerRegistry: null,
  },
  zones: [{ id: 'zone-z3', code: 'Z3', name: 'Catação', position: 3 }],
  leaders: [],
  accessOrgs: [],
};

/** Monta o painel de itens com o item CT-01 aberto na gaveta, com os dados base já respondidos. */
export function renderItemsPanel(user: SessionUser, { open = true }: { open?: boolean } = {}) {
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user })),
    http.get('/api/projects/:id', () => HttpResponse.json(projectDetail)),
    http.get('/api/projects/:id/overview', () => HttpResponse.json(overviewFixture)),
    http.get('/api/items/:id', () => HttpResponse.json(itemDetailFixture)),
    http.get('/api/projects/:id/photos', () => HttpResponse.json({ photos: [], nextBefore: null })),
  );
  return renderWithProviders(<AppRoutes />, {
    route: `/admin/projetos/${P}/itens${open ? `?item=${ITEM}` : ''}`,
    user,
  });
}

/** Monta uma aba do projeto (marcos, pendências, documentos…) com os dados base respondidos. */
export function renderProjectTab(user: SessionUser, tab: string, overview: OverviewResponse = overviewFixture) {
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json({ user })),
    http.get('/api/projects/:id', () => HttpResponse.json(projectDetail)),
    http.get('/api/projects/:id/overview', () => HttpResponse.json(overview)),
  );
  return renderWithProviders(<AppRoutes />, { route: `/admin/projetos/${P}/${tab}`, user });
}
