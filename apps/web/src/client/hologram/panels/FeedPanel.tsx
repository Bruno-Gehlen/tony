import type { FeedItem } from '@tony/shared';
import { fmtRelative } from '../../../lib/format';
import styles from '../hud.module.css';

const SHOWN = 3;

/** Topo-direita do HUD: as 3 atualizações mais recentes (de `overview.feed`, já em ordem). */
export function FeedPanel({ entries }: { entries: FeedItem[] }) {
  const now = new Date();
  const shown = entries.slice(0, SHOWN);
  return (
    <section aria-label="Últimas atualizações" className={`${styles.hud} ${styles.tr}`}>
      <div className={styles.label}>Últimas atualizações</div>
      {shown.length === 0 ? (
        <p className={styles.muted}>Nenhuma atualização registrada ainda.</p>
      ) : (
        <ul className={styles.feed}>
          {shown.map((e) => (
            <li key={e.id}>
              <time dateTime={e.endedAt}>{fmtRelative(e.endedAt, now)}</time>
              <span>
                <b>{e.itemName ?? 'Obra'}</b> — {e.summary}
                {e.photos.length > 0 && (
                  <>
                    {' '}
                    <span className={styles.photoCount}>
                      {e.photos.length === 1 ? '+1 foto' : `+${e.photos.length} fotos`}
                    </span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
