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
];
