import { useEffect, useState } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { qk } from './query-keys';

/*
 * Regra para todos os formulários de edição (gaveta do item, marcos, pendências):
 * o tempo real só invalida consultas; ao chegarem dados novos do servidor, um campo
 * só adota o valor do servidor quando NÃO tem edição pendente (useAutosave com status
 * `pending` ou `saving`). Assim o eco da própria mudança não atropela a digitação.
 */

/** Chaves a invalidar para um evento `change` do stream. */
export function invalidationFor(projectId: string, e: { type: string; itemId?: string }): QueryKey[] {
  switch (e.type) {
    case 'item':
      return e.itemId
        ? [
            qk.overview(projectId),
            qk.item(projectId, e.itemId),
            qk.history(projectId, e.itemId),
            qk.curve(projectId),
            qk.feed(projectId),
          ]
        : [qk.overview(projectId), qk.curve(projectId), qk.feed(projectId)];
    case 'feed':
      return [qk.overview(projectId), qk.feed(projectId)];
    case 'milestones':
    case 'pendings':
      // O marco final muda a entrega prevista, que a curva também mostra.
      return [qk.overview(projectId), qk.curve(projectId)];
    case 'photos':
      return [
        qk.overview(projectId),
        qk.photos(projectId), // prefixo: pega também as variações por item
        ...(e.itemId ? [qk.item(projectId, e.itemId)] : []),
      ];
    case 'documents':
      return [qk.documents(projectId)];
    default: // structure, project e tipos desconhecidos: tudo do projeto
      return [qk.project(projectId)];
  }
}

/**
 * Mantém um EventSource aberto por projeto e invalida as consultas afetadas.
 * `connected` começa verdadeiro (não pisca "Reconectando…" no carregamento) e só
 * vira falso quando o navegador reporta erro; volta a verdadeiro no próximo `ready`.
 */
export function useProjectStream(projectId: string): { connected: boolean } {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    const es = new EventSource(`/api/projects/${projectId}/stream`);
    let readyCount = 0;

    const onReady = () => {
      readyCount += 1;
      setConnected(true);
      // Reconexão: o que aconteceu enquanto estávamos fora foi perdido.
      if (readyCount > 1) void qc.invalidateQueries({ queryKey: qk.project(projectId) });
    };
    const onChange = (e: MessageEvent<string>) => {
      let data: { type?: string; itemId?: string };
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      for (const queryKey of invalidationFor(projectId, { type: data.type ?? '', itemId: data.itemId })) {
        void qc.invalidateQueries({ queryKey });
      }
    };
    const onError = () => setConnected(false);

    es.addEventListener('ready', onReady);
    es.addEventListener('change', onChange as EventListener);
    es.onerror = onError;
    return () => {
      es.removeEventListener('ready', onReady);
      es.removeEventListener('change', onChange as EventListener);
      es.close();
    };
  }, [projectId, qc]);

  return { connected };
}
