import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  formatBR,
  todayInSaoPaulo,
  VISUAL_LABEL,
  type ItemDetailResponse,
  type OverviewItem,
  type OverviewResponse,
  type PhotoDto,
  type PhotosResponse,
} from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { fmtPct, fmtRelative } from '../../lib/format';
import { qk } from '../../lib/query-keys';
import { SituationBadge } from '../../ui/SituationBadge';
import { RetryImg } from '../RetryImg';
import { PhotoViewer } from '../photos/PhotoViewer';
import styles from './detail.module.css';

export interface ItemDetailPanelProps {
  projectId: string;
  itemId: string;
  /** Também chamado quando a API devolve 404 (item excluído). */
  onClose(): void;
  /** No holograma: "Ver nos dados →". */
  onShowInData?(): void;
  /** Fora do holograma, se ele estiver disponível: "◈ Ver no holograma". */
  onShowInHologram?(): void;
  /** A tag do item não existe no modelo 3D: mostra a nota "Sem peça no modelo 3D". */
  withoutNode?: boolean;
}

/** Consultas que trazem URLs assinadas (10 min) ficam no máximo 5 min sem buscar de novo. */
const STALE_MS = 5 * 60_000;
const RECENT_PHOTOS = 3;
const ORIGIN_LABEL = { factory: 'Fábrica', site: 'Obra' } as const;

type Stage = OverviewItem['stages'][number];

/** Erro 4xx (ex.: 404 de item excluído) não melhora tentando de novo: o painel fecha logo. */
const retryUnlessClientError = (failures: number, err: ApiError): boolean =>
  !(err instanceof ApiError && err.status >= 400 && err.status < 500) && failures < 3;

const dm = (d: string) => formatBR(d).slice(0, 5);

function stageState(s: Stage, item: OverviewItem): 'done' | 'doing' | 'todo' {
  if (s.percent >= 100) return 'done';
  if (s.percent > 0 || s.position === item.currentStage) return 'doing';
  return 'todo';
}

function stageWhen(s: Stage, state: 'done' | 'doing' | 'todo'): string {
  if (state === 'done') return 'concluída';
  if (state === 'doing') return `previsão ${s.forecastEnd ? dm(s.forecastEnd) : '—'}`;
  return `prevista ${s.plannedEnd ? dm(s.plannedEnd) : '—'}`;
}

function photoCaption(p: PhotoDto): string {
  const origin = p.origin ? ORIGIN_LABEL[p.origin] : 'Foto';
  return p.takenAt ? `${origin} · ${dm(todayInSaoPaulo(new Date(p.takenAt)))}` : origin;
}

function updatedText(iso: string | null): string {
  if (!iso) return 'Sem atualizações registradas';
  const rel = fmtRelative(iso, new Date());
  return /^\d/.test(rel) ? `Atualizado em ${rel}` : `Atualizado ${rel}`;
}

/**
 * Detalhe do item (§6.1): usado no HUD do holograma e na gaveta de reserva do modo Dados.
 * Busca o item e as 3 fotos mais recentes; não depende do layout de quem o mostra.
 */
export function ItemDetailPanel({
  projectId,
  itemId,
  onClose,
  onShowInData,
  onShowInHologram,
  withoutNode = false,
}: ItemDetailPanelProps) {
  const detail = useQuery<ItemDetailResponse, ApiError>({
    queryKey: qk.item(projectId, itemId),
    queryFn: () => api<ItemDetailResponse>(`/api/items/${itemId}`),
    staleTime: STALE_MS,
    retry: retryUnlessClientError,
  });
  const photos = useQuery<PhotosResponse, ApiError>({
    queryKey: qk.photoList(projectId, { itemId, limit: RECENT_PHOTOS }),
    queryFn: () => api<PhotosResponse>(`/api/projects/${projectId}/photos?itemId=${encodeURIComponent(itemId)}&limit=${RECENT_PHOTOS}`),
    staleTime: STALE_MS,
  });
  const zoneId = detail.data?.item.zoneId;
  // Mesma consulta do `ClientLayout` (já está no cache); aqui só para o código da zona.
  const zone = useQuery<OverviewResponse, ApiError, OverviewResponse['zones'][number] | undefined>({
    queryKey: qk.overview(projectId),
    queryFn: () => api<OverviewResponse>(`/api/projects/${projectId}/overview`),
    select: (o) => o.zones.find((z) => z.id === zoneId),
    enabled: zoneId !== undefined,
  }).data;

  const [viewing, setViewing] = useState<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const gone = detail.error instanceof ApiError && detail.error.status === 404;
  useEffect(() => {
    if (gone) onCloseRef.current();
  }, [gone]);

  const closeButton = (
    <button type="button" className={styles.close} aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}>
      ×
    </button>
  );

  if (!detail.data) {
    return (
      <div className={styles.panel}>
        <div className={styles.head}>
          {detail.isLoading ? <p role="status">Carregando…</p> : <p role="alert">{detail.error?.message ?? 'Item não encontrado.'}</p>}
          {closeButton}
        </div>
      </div>
    );
  }

  const { item, tasks, notes } = detail.data;
  const stages = [...item.stages].sort((a, b) => a.position - b.position);
  const lastNote = notes
    .filter((n) => n.visibility === 'client')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const photoList = photos.data?.photos ?? [];

  return (
    <div className={styles.panel}>
      <div className={styles.head}>
        <div>
          <div className={styles.label}>{zone ? `${zone.code} · ${item.tag}` : item.tag}</div>
          <h2 className={styles.title}>{item.name}</h2>
        </div>
        {closeButton}
      </div>

      <div className={styles.badges}>
        <span className={styles.visualBadge} data-visual={item.visual}>
          <span aria-hidden="true">●</span>
          <span>{VISUAL_LABEL[item.visual]}</span>
        </span>
        <SituationBadge situation={item.situation} />
      </div>
      {withoutNode && <p className={styles.noNode}>Sem peça no modelo 3D</p>}

      <div className={styles.bigPct}>
        <span className={styles.bigPctValue}>{fmtPct(item.percent)}</span>
        <span className={styles.muted}>concluído</span>
      </div>
      <div className={styles.bar} aria-hidden="true">
        {item.percent !== null && <i style={{ width: `${item.percent}%` }} />}
      </div>

      <section className={styles.section}>
        <h3 className={styles.label} id={`etapas-${itemId}`}>Etapas</h3>
        <ul className={styles.stages} aria-labelledby={`etapas-${itemId}`}>
          {stages.map((s) => {
            const state = stageState(s, item);
            return (
              <li key={s.id} className={styles.stage} data-state={state}>
                <span className={styles.stageIcon} aria-hidden="true" style={{ ['--p' as string]: `${s.percent}%` }} />
                <span className={styles.stageName}>{s.name}</span>
                <span className={styles.stageWhen}>{stageWhen(s, state)}</span>
                <span className={styles.stagePct}>{fmtPct(s.percent)}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={styles.section}>
        <h3 className={styles.label} id={`feito-${itemId}`}>O que já foi feito</h3>
        {tasks.done.length ? (
          <ul className={`${styles.checks} ${styles.checksDone}`} aria-labelledby={`feito-${itemId}`}>
            {tasks.done.map((t) => (
              <li key={t.id}>{t.text}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Nada registrado ainda.</p>
        )}
      </section>

      <section className={styles.section}>
        <h3 className={styles.label} id={`falta-${itemId}`}>O que falta</h3>
        {tasks.todo.length ? (
          <ul className={styles.checks} aria-labelledby={`falta-${itemId}`}>
            {tasks.todo.map((t) => (
              <li key={t.id}>{t.text}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Nada pendente.</p>
        )}
      </section>

      {lastNote && (
        <section className={styles.section}>
          <h3 className={styles.label}>Nota da equipe</h3>
          <blockquote className={styles.note}>
            <p>{lastNote.text}</p>
            <footer>
              {lastNote.author.name} · {formatBR(todayInSaoPaulo(new Date(lastNote.createdAt)))}
            </footer>
          </blockquote>
        </section>
      )}

      <section className={styles.section}>
        <h3 className={styles.label} id={`fotos-${itemId}`}>Fotos recentes</h3>
        {photos.isLoading ? (
          <p className={styles.muted}>Carregando fotos…</p>
        ) : photoList.length ? (
          <ul className={styles.photos} aria-labelledby={`fotos-${itemId}`}>
            {photoList.map((p) => (
              <li key={p.id}>
                <button type="button" className={styles.photo} aria-label={`Abrir foto: ${p.caption ?? photoCaption(p)}`} onClick={() => setViewing(photoList.indexOf(p))}>
                  <RetryImg src={p.thumbUrl} alt={p.caption ?? `Foto de ${item.tag}`} onRetry={() => void photos.refetch()} />
                  <span>{photoCaption(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Nenhuma foto deste item ainda.</p>
        )}
      </section>

      {viewing !== null && photoList.length > 0 && (
        <PhotoViewer
          photos={photoList}
          index={Math.min(viewing, photoList.length - 1)}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onImageError={() => void photos.refetch()}
        />
      )}

      <div className={styles.meta}>
        <span>{updatedText(item.updatedAt)}</span>
        {onShowInData && (
          <button type="button" className={styles.link} onClick={onShowInData}>
            Ver nos dados →
          </button>
        )}
        {onShowInHologram && (
          <button type="button" className={styles.link} onClick={onShowInHologram}>
            ◈ Ver no holograma
          </button>
        )}
      </div>
    </div>
  );
}
