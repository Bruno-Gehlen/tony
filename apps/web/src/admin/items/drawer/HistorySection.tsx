import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatBR, type HistoryResponse, type HistoryRowOut } from '@tony/shared';
import type { z } from 'zod';
import { api, ApiError } from '../../../lib/api';
import { fmtRelative } from '../../../lib/format';
import { qk } from '../../../lib/query-keys';
import { Button } from '../../../ui/Button';
import { useToast } from '../../../ui/Toast';
import styles from './drawer.module.css';

type Row = HistoryRowOut;
type HistoryResult = z.infer<typeof HistoryResponse>;

const RESTORABLE: Record<string, string[]> = { stage: ['percent', 'forecastEnd'], task: ['done', 'text'] };

export const isRestorable = (r: Row) => RESTORABLE[r.entity]?.includes(r.field) === true && r.before !== undefined;

/** Valor do evento para leitura: datas dd/mm/aaaa, % com "%", booleanos "feito"/"aberto". */
export function fmtValue(r: Pick<Row, 'entity' | 'field'>, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (r.entity === 'stage' && r.field === 'percent' && typeof v === 'number') return `${v}%`;
  if (r.entity === 'stage' && r.field === 'forecastEnd' && typeof v === 'string') return formatBR(v);
  if (typeof v === 'boolean') return v ? 'feito' : 'aberto';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  return '—';
}

interface Props {
  projectId: string;
  itemId: string;
}

export function HistorySection({ projectId, itemId }: Props) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: qk.history(projectId, itemId),
    queryFn: () => api<HistoryResult>(`/api/items/${itemId}/history`),
    enabled: open,
  });
  const restore = useMutation({
    mutationFn: (eventId: number) => api(`/api/events/${eventId}/restore`, { method: 'POST' }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) }),
        qc.invalidateQueries({ queryKey: qk.overview(projectId) }),
        qc.invalidateQueries({ queryKey: qk.history(projectId, itemId) }),
      ]),
    onError: (e) => toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível restaurar.', tone: 'error' }),
  });

  const rows = q.data?.history ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const now = new Date();

  return (
    <details className={styles.history} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={styles.label}>Histórico</summary>
      {q.isLoading && <p role="status">Carregando…</p>}
      {q.error && <p role="alert">{q.error.message}</p>}
      {q.data && rows.length === 0 && <p className={styles.hint}>Nenhuma alteração ainda.</p>}
      {rows.length > 0 && (
        <ul className={styles.historyList} aria-label="Histórico do item">
          {rows.map((r) => {
            const original = r.revertsEventId !== null ? byId.get(r.revertsEventId) : undefined;
            return (
              <li key={r.id} className={styles.historyRow}>
                <span className={styles.hint}>{`${fmtRelative(r.at, now)} · ${r.user.name}`}</span>
                <span>{r.label}</span>
                <span className={styles.historyChange}>{`${fmtValue(r, r.before)} → ${fmtValue(r, r.after)}`}</span>
                {r.revertsEventId !== null && (
                  <span className={styles.reverted}>
                    {original ? `(desfeito) · reverte a alteração de ${fmtRelative(original.at, now)}` : '(desfeito)'}
                  </span>
                )}
                {isRestorable(r) && (
                  <Button
                    variant="ghost"
                    disabled={restore.isPending}
                    aria-label={`Restaurar este valor: ${r.label}`}
                    onClick={() => restore.mutate(r.id)}
                  >
                    Restaurar este valor
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}

