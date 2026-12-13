import type { World } from './factories.js';

/** Usuário do mundo de teste que enxerga o recurso (controle positivo: não pode receber 404). */
export type AllowedUser = 'clientUserA' | 'leader' | 'admin';

export type IsolationRoute = [
  method: 'GET' | 'PATCH' | 'POST' | 'PUT' | 'DELETE',
  url: (w: World) => string,
  /** padrão: clientUserA */
  allowed?: AllowedUser,
];

/**
 * Rotas de recurso do projeto A que o cliente da prefeitura B nunca pode enxergar (sempre 404).
 * As tarefas seguintes acrescentam suas rotas aqui.
 * O stream SSE (`GET /api/projects/:id/stream`) fica de fora: app.inject não encerra uma resposta
 * hijacked, então o controle positivo travaria. realtime.test.ts cobre o 404 e o acesso permitido.
 */
export const ISOLATION_ROUTES: IsolationRoute[] = [
  ['GET', (w) => `/api/projects/${w.projectA.id}`],
  ['PATCH', (w) => `/api/projects/${w.projectA.id}`, 'admin'],
  ['PATCH', (w) => `/api/stages/${w.projectA.stageIds['CT-01:3']}`, 'leader'],
  ['GET', (w) => `/api/projects/${w.projectA.id}/overview`],
  ['GET', (w) => `/api/projects/${w.projectA.id}/curve`],
  ['GET', (w) => `/api/projects/${w.projectA.id}/feed`],
  ['GET', (w) => `/api/items/${w.projectA.itemIds['CT-01']}`],
  ['GET', (w) => `/api/items/${w.projectA.itemIds['CT-01']}/history`, 'leader'],
  ['GET', (w) => `/api/projects/${w.projectA.id}/photos`],
  ['GET', (w) => `/api/projects/${w.projectA.id}/documents`],
  ['GET', (w) => `/api/documents/${w.projectA.documentId}/download`],
  ['PATCH', (w) => `/api/milestones/${w.projectA.milestoneId}`, 'leader'],
  ['DELETE', (w) => `/api/milestones/${w.projectA.milestoneId}`, 'admin'],
  ['PATCH', (w) => `/api/pendings/${w.projectA.pendingId}`, 'leader'],
  ['DELETE', (w) => `/api/pendings/${w.projectA.pendingId}`, 'leader'],
  ['GET', (w) => `/api/projects/${w.projectA.id}/export.xlsx`],
  ['GET', (w) => `/api/projects/${w.projectA.id}/planning/template.xlsx`, 'admin'],
  ['GET', (w) => `/api/projects/${w.projectA.id}/baseline`, 'admin'],
  ['POST', (w) => `/api/projects/${w.projectA.id}/planning/import?apply=0`, 'admin'],
  ['GET', (w) => `/api/projects/${w.projectA.id}/photos?itemId=${w.projectA.itemIds['CT-01']}`],
];
