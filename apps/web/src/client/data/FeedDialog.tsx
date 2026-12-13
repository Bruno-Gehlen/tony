import { useInfiniteQuery } from '@tanstack/react-query';
import type { FeedResponse } from '@tony/shared';
import { api, type ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Dialog } from '../../ui/Dialog';
import { FeedList } from './FeedList';
import styles from '../client.module.css';

const PAGE_SIZE = 20;
/** Traz URLs assinadas de miniaturas (10 min): no máximo 5 min sem buscar de novo. */
const STALE_MS = 5 * 60_000;

interface Props {
  projectId: string;
  onClose(): void;
}

/**
 * Histórico completo das atualizações, 20 por página, paginado por `nextBefore`.
 * `qk.feed(id)` guarda páginas (`useInfiniteQuery`); o tempo real a invalida.
 */
export function FeedDialog({ projectId, onClose }: Props) {
  const feed = useInfiniteQuery<FeedResponse, ApiError>({
    queryKey: qk.feed(projectId),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (pageParam) params.set('before', pageParam as string);
      return api<FeedResponse>(`/api/projects/${projectId}/feed?${params.toString()}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    staleTime: STALE_MS,
  });

  const entries = feed.data?.pages.flatMap((p) => p.feed) ?? [];
  return (
    <Dialog title="Todas as atualizações" onClose={onClose}>
      {feed.isLoading ? (
        <p role="status">Carregando…</p>
      ) : feed.error && !feed.data ? (
        <p role="alert">{feed.error.message}</p>
      ) : (
        <FeedList entries={entries} onPhotoError={() => void feed.refetch()} />
      )}
      <div className={styles.dialogActions}>
        {feed.hasNextPage && (
          <button type="button" className={styles.linkButton} disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
            {feed.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
        <button type="button" className={styles.linkButton} onClick={onClose}>
          Fechar
        </button>
      </div>
    </Dialog>
  );
}
