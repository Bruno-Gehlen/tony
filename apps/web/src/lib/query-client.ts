import { QueryClient, type QueryClientConfig } from '@tanstack/react-query';
import { setUnauthorizedHandler } from './api';
import { qk } from './query-keys';

/** O QueryClient do app: um 401 em qualquer chamada fora de `/api/auth/*` encerra a sessão na tela (RequireRole leva a /entrar?voltar=). */
export function createQueryClient(config?: QueryClientConfig): QueryClient {
  const qc = new QueryClient(config);
  setUnauthorizedHandler(() => {
    // Uma conferência da sessão em andamento não pode trazer o usuário de volta depois.
    void qc.cancelQueries({ queryKey: qk.me }).then(() => qc.setQueryData(qk.me, { user: null }));
  });
  return qc;
}
