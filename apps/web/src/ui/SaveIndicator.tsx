import type { ApiError } from '../lib/api';
import type { AutosaveStatus } from '../lib/autosave';
import styles from './ui.module.css';

interface Props {
  status: AutosaveStatus;
  error: ApiError | null;
  onRetry(): void;
}

/** "Salvando…" / "Salvo" / "Não salvo · Tentar de novo" (com a mensagem da API no `title` e, fora erro de rede, visível). */
export function SaveIndicator({ status, error, onRetry }: Props) {
  return (
    <span aria-live="polite" className={styles.saveIndicator}>
      {(status === 'pending' || status === 'saving') && <span>Salvando…</span>}
      {status === 'saved' && <span>Salvo</span>}
      {status === 'error' && (
        <>
          {/* Sem rede, o botão já diz tudo; os demais erros mostram a mensagem (o title não aparece no toque). */}
          {error && error.status !== 0 && <span className={styles.saveError}>{error.message}</span>}
          <button type="button" className={styles.saveRetry} title={error?.message} onClick={onRetry}>
            Não salvo · Tentar de novo
          </button>
        </>
      )}
    </span>
  );
}
