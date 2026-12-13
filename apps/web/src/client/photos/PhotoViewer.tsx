import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { formatBR, todayInSaoPaulo, type PhotoDto } from '@tony/shared';
import { RetryImg } from '../RetryImg';
import styles from './photos.module.css';

export const PHOTO_ORIGIN_LABEL = { factory: 'Fábrica', site: 'Obra' } as const;

/** Data da foto em dd/mm/aaaa no fuso de São Paulo, ou "sem data". */
export const photoDate = (p: PhotoDto): string => (p.takenAt ? formatBR(todayInSaoPaulo(new Date(p.takenAt))) : 'sem data');

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const SWIPE_PX = 50;

export interface PhotoViewerProps {
  photos: PhotoDto[];
  index: number;
  onIndex(i: number): void;
  onClose(): void;
  /** Uma imagem não carregou (URL assinada vencida): quem tem a consulta a busca de novo. */
  onImageError?(): void;
}

/** Visualizador em tela cheia: ← →, Esc, deslizar no celular; foco preso e devolvido a quem abriu. */
export function PhotoViewer({ photos, index, onIndex, onClose, onImageError }: PhotoViewerProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const live = useRef({ photos, index, onIndex, onClose });
  live.current = { photos, index, onIndex, onClose };

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const { photos: list, index: i, onIndex: go, onClose: close } = live.current;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowRight') {
        if (i < list.length - 1) go(i + 1);
      } else if (e.key === 'ArrowLeft') {
        if (i > 0) go(i - 1);
      } else if (e.key === 'Tab' && ref.current) {
        const nodes = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (nodes.length === 0) {
          e.preventDefault();
          return;
        }
        const first = nodes[0]!;
        const last = nodes[nodes.length - 1]!;
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        } else if (!ref.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  const photo = photos[index];
  if (!photo) return null;
  const meta = [photoDate(photo), photo.origin ? PHOTO_ORIGIN_LABEL[photo.origin] : null, photo.itemName].filter(Boolean).join(' · ');
  const alt = photo.caption ?? (photo.itemName ? `Foto de ${photo.itemName}` : 'Foto');

  // Portal no body: ancestrais com backdrop-filter/overflow (HUD, gaveta) prenderiam o `position: fixed`.
  return createPortal(
    <div className={styles.viewer} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.viewerBody}
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (start === null || end === undefined) return;
          const dx = end - start;
          if (dx <= -SWIPE_PX && index < photos.length - 1) onIndex(index + 1);
          else if (dx >= SWIPE_PX && index > 0) onIndex(index - 1);
        }}
      >
        <div className={styles.viewerBar}>
          <h2 id={titleId} className={styles.viewerTitle}>
            {photo.caption ?? 'Foto'}
          </h2>
          <span className={styles.viewerCount}>
            {index + 1} de {photos.length}
          </span>
          <button type="button" className={styles.viewerBtn} aria-label="Fechar" title="Fechar (Esc)" onClick={onClose}>
            ×
          </button>
        </div>
        <div className={styles.viewerStage}>
          <button type="button" className={styles.navBtn} aria-label="Foto anterior" disabled={index === 0} onClick={() => onIndex(index - 1)}>
            ‹
          </button>
          <RetryImg key={photo.id} className={styles.viewerImg} src={photo.mediumUrl} alt={alt} loading="eager" onRetry={onImageError} />
          <button type="button" className={styles.navBtn} aria-label="Próxima foto" disabled={index >= photos.length - 1} onClick={() => onIndex(index + 1)}>
            ›
          </button>
        </div>
        <div className={styles.viewerBar}>
          <span className={styles.viewerMeta}>{meta}</span>
          <a className={styles.viewerLink} href={photo.originalUrl} target="_blank" rel="noopener noreferrer">
            Abrir original
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
