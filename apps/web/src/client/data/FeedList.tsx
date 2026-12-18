import type { FeedItem } from '@tony/shared';
import { fmtRelative } from '../../lib/format';
import { RetryImg } from '../RetryImg';
import styles from '../client.module.css';

interface Props {
  entries: FeedItem[];
  /** Uma miniatura falhou (URL assinada vencida): pede a consulta de novo, uma vez. */
  onPhotoError?(): void;
}

/** Atualizações (§6.2 item 10): hora, "tag · item", resumo, nota para o cliente e miniaturas. */
export function FeedList({ entries, onPhotoError }: Props) {
  if (entries.length === 0) return <p className={styles.empty}>Nenhuma atualização registrada ainda.</p>;
  const now = new Date();
  return (
    <ul className={styles.feedList}>
      {entries.map((e) => (
        <li key={e.id} className={styles.feedEntry}>
          <time className={styles.feedTime} dateTime={e.endedAt}>
            {fmtRelative(e.endedAt, now)}
          </time>
          <div className={styles.feedBody}>
            <strong>{e.itemTag ? `${e.itemTag} · ${e.itemName}` : 'Obra'}</strong>
            <span>{e.summary}</span>
            {e.clientNote && <em>{e.clientNote}</em>}
          </div>
          {e.photos.length > 0 && (
            <div className={styles.feedThumbs}>
              {e.photos.map((ph) => (
                <RetryImg key={ph.id} src={ph.thumbUrl} alt={e.itemTag ? `Foto de ${e.itemTag}` : 'Foto da obra'} onRetry={onPhotoError} />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
