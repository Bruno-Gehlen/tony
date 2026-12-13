import { createContext, useContext } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { OverviewResponse } from '@tony/shared';
import type { ApiError } from '../lib/api';

export interface ClientProject {
  /** Id do projeto, tirado da lista `qk.projects` pelo código da URL. */
  projectId: string;
  /** O `:codigo` da URL (`/p/:codigo`). */
  code: string;
  /** `GET /api/projects/:id/overview`, já pedido pelo `ClientLayout`. */
  overview: UseQueryResult<OverviewResponse, ApiError>;
}

/** Preenchido pelo `ClientLayout` depois de resolver o código: os filhos não buscam de novo. */
export const ClientProjectContext = createContext<ClientProject | null>(null);

/** O projeto da tela do cliente. Só dentro de `/p/:codigo` (abaixo do `ClientLayout`). */
export function useClientProject(): ClientProject {
  const ctx = useContext(ClientProjectContext);
  if (!ctx) throw new Error('useClientProject fora do ClientLayout');
  return ctx;
}
