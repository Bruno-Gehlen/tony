import { useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import type { PhotoDto, PhotosResponse } from '@tony/shared';
import { api, type ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { useClientProject } from '../use-client-project';
import { RetryImg } from '../RetryImg';
import { PHOTO_ORIGIN_LABEL, PhotoViewer, photoDate } from './PhotoViewer';
import styles from './photos.module.css';

const PAGE_SIZE = 40;
/** Traz URLs assinadas (10 min): no máximo 5 min sem buscar de novo. */
const STALE_MS = 5 * 60_000;

interface Filters {
  zoneId?: string;
  itemId?: string;
  origin?: 'factory' | 'site';
  from?: string;
  to?: string;
}

const ORIGIN_FROM_URL = { fabrica: 'factory', obra: 'site' } as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function filtersFromUrl(sp: URLSearchParams): Filters {
  const f: Filters = {};
  const zona = sp.get('zona');
  const item = sp.get('item');
  const origem = sp.get('origem');
  const de = sp.get('de');
  const ate = sp.get('ate');
  if (zona) f.zoneId = zona;
  if (item) f.itemId = item;
  if (origem === 'fabrica' || origem === 'obra') f.origin = ORIGIN_FROM_URL[origem];
  if (de && DATE_RE.test(de)) f.from = `${de}T00:00:00-03:00`;
  if (ate && DATE_RE.test(ate)) f.to = `${ate}T23:59:59.999-03:00`;
  return f;
}

function toQueryString(f: Filters, before: string | null): string {
  const q = new URLSearchParams();
  if (f.zoneId) q.set('zoneId', f.zoneId);
  if (f.itemId) q.set('itemId', f.itemId);
  if (f.origin) q.set('origin', f.origin);
  if (f.from) q.set('from', f.from);
  if (f.to) q.set('to', f.to);
  if (before) q.set('before', before);
  q.set('limit', String(PAGE_SIZE));
  return q.toString();
}

export function PhotosPage() {
  const { projectId, overview } = useClientProject();
  const queryClient = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState<number | null>(null);
  const filters = filtersFromUrl(sp);
  const hasFilters = ['zona', 'item', 'origem', 'de', 'ate'].some((k) => sp.has(k));

  const zones = overview.data?.zones ?? [];
  const allItems = overview.data?.items ?? [];
  const zone = sp.get('zona') ?? '';
  const items = zone ? allItems.filter((i) => i.zoneId === zone) : allItems;

  const photos = useInfiniteQuery<PhotosResponse, ApiError>({
    queryKey: qk.photoList(projectId, filters),
    queryFn: ({ pageParam }) => api<PhotosResponse>(`/api/projects/${projectId}/photos?${toQueryString(filters, pageParam as string | null)}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    staleTime: STALE_MS,
  });
  const list = photos.data?.pages.flatMap((p) => p.photos) ?? [];

  // Uma falha de imagem pede a lista de novo uma vez por carga (as demais imagens da mesma carga esperam).
  const retriedAt = useRef(0);
  const onImageError = () => {
    if (retriedAt.current === photos.dataUpdatedAt) return;
    retriedAt.current = photos.dataUpdatedAt;
    void queryClient.invalidateQueries({ queryKey: qk.photoList(projectId, filters) });
  };

  const setParam = (key: string, value: string) => {
    setSp(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key === 'zona' && value) {
          const it = next.get('item');
          if (it && allItems.find((i) => i.id === it)?.zoneId !== value) next.delete('item');
        }
        return next;
      },
      { replace: true },
    );
  };
  const clear = () => setSp(new URLSearchParams(), { replace: true });

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Fotos</h1>
      <div className={styles.filters}>
        <label className={styles.field}>
          <span>Zona</span>
          <select value={zone} onChange={(e) => setParam('zona', e.target.value)}>
            <option value="">Todas</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} · {z.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Item</span>
          <select value={sp.get('item') ?? ''} onChange={(e) => setParam('item', e.target.value)}>
            <option value="">Todos</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.tag} · {i.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Origem</span>
          <select value={sp.get('origem') ?? ''} onChange={(e) => setParam('origem', e.target.value)}>
            <option value="">Todas</option>
            <option value="fabrica">Fábrica</option>
            <option value="obra">Obra</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>De</span>
          <input type="date" value={sp.get('de') ?? ''} onChange={(e) => setParam('de', e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Até</span>
          <input type="date" value={sp.get('ate') ?? ''} onChange={(e) => setParam('ate', e.target.value)} />
        </label>
        {hasFilters && (
          <Button variant="ghost" onClick={clear}>
            Limpar filtros
          </Button>
        )}
      </div>

      {photos.isLoading ? (
        <p role="status" className={styles.muted}>
          Carregando…
        </p>
      ) : photos.error && !photos.data ? (
        <p role="alert">{photos.error.message}</p>
      ) : list.length === 0 ? (
        <EmptyState text="Nenhuma foto encontrada.">
          {hasFilters && (
            <Button variant="ghost" onClick={clear}>
              Limpar filtros
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <ul className={styles.grid} aria-label="Fotos">
            {list.map((p, i) => (
              <li key={p.id} className={styles.card}>
                <button type="button" className={styles.thumb} aria-label={`Abrir foto: ${photoLabel(p)}`} onClick={() => setOpen(i)}>
                  <RetryImg src={p.thumbUrl} alt={photoLabel(p)} onRetry={onImageError} />
                </button>
                <div className={styles.cardMeta}>
                  <span>{photoDate(p)}</span>
                  {p.caption && <span className={styles.cardCaption}>{p.caption}</span>}
                  {p.origin && <span className={styles.origin}>{PHOTO_ORIGIN_LABEL[p.origin]}</span>}
                  <span className={styles.cardItem}>
                    {tagOf(allItems, p.itemId)}
                    {p.itemName ?? ''}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {photos.hasNextPage && (
            <div className={styles.more}>
              <Button variant="ghost" onClick={() => void photos.fetchNextPage()} disabled={photos.isFetchingNextPage}>
                Carregar mais
              </Button>
            </div>
          )}
        </>
      )}

      {open !== null && list.length > 0 && (
        <PhotoViewer photos={list} index={Math.min(open, list.length - 1)} onIndex={setOpen} onClose={() => setOpen(null)} onImageError={onImageError} />
      )}
    </div>
  );
}

const photoLabel = (p: PhotoDto): string => p.caption ?? (p.itemName ? `Foto de ${p.itemName}` : 'Foto');

function tagOf(items: { id: string; tag: string }[], itemId: string | null): string {
  const tag = items.find((i) => i.id === itemId)?.tag;
  return tag ? `${tag} · ` : '';
}
