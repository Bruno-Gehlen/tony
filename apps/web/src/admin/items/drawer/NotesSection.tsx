import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatBR, todayInSaoPaulo, type ItemDetailResponse, type NoteResponse } from '@tony/shared';
import type { z } from 'zod';
import { api, ApiError } from '../../../lib/api';
import { qk } from '../../../lib/query-keys';
import { Button } from '../../../ui/Button';
import type { OnSaved } from './ItemDrawer';
import styles from './drawer.module.css';

type NoteResult = z.infer<typeof NoteResponse>;
type Visibility = 'client' | 'internal';

export const INTERNAL_NOTE_LABEL = 'Nota interna · o cliente não vê';
const LABEL: Record<Visibility, string> = { client: 'Nota para o cliente', internal: INTERNAL_NOTE_LABEL };

interface Props {
  projectId: string;
  itemId: string;
  notes: ItemDetailResponse['notes'];
  onSaved: OnSaved;
}

/** Nota não é salvamento na hora: é uma mensagem, publicada pelo botão. */
export function NotesSection({ projectId, itemId, notes, onSaved }: Props) {
  const sorted = [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <NoteForm projectId={projectId} itemId={itemId} visibility="client" onSaved={onSaved} />
      <NoteForm projectId={projectId} itemId={itemId} visibility="internal" onSaved={onSaved} />
      {sorted.length > 0 && (
        <ul className={styles.notes} aria-label="Notas do item">
          {sorted.map((n) => (
            <li key={n.id} className={n.visibility === 'internal' ? `${styles.note} ${styles.internal}` : styles.note}>
              {n.visibility === 'internal' && <span className={styles.internalLabel}>{INTERNAL_NOTE_LABEL}</span>}
              <p>{n.text}</p>
              <span className={styles.hint}>{`${n.author.name} · ${formatBR(todayInSaoPaulo(new Date(n.createdAt)))}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function NoteForm({ projectId, itemId, visibility, onSaved }: Omit<Props, 'notes'> & { visibility: Visibility }) {
  const qc = useQueryClient();
  const fieldId = useId();
  const [text, setText] = useState('');
  const publish = useMutation({
    mutationFn: () => api<NoteResult>(`/api/items/${itemId}/notes`, { method: 'POST', body: { text, visibility } }),
    onSuccess: (res) => {
      setText('');
      if (res.events.length > 0) onSaved(res.events);
      void qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) });
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
    },
  });
  const err = publish.error;
  const message = err ? ((err instanceof ApiError && err.fields?.text) || err.message) : null;
  const internal = visibility === 'internal';

  return (
    <section className={internal ? `${styles.section} ${styles.internal}` : styles.section} data-internal={internal ? '' : undefined}>
      <label htmlFor={fieldId} className={styles.label}>
        {LABEL[visibility]}
      </label>
      <textarea id={fieldId} className={styles.textarea} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      {message && <p className={styles.error}>{message}</p>}
      <Button variant="ghost" disabled={!text.trim() || publish.isPending} onClick={() => publish.mutate()}>
        Publicar nota
      </Button>
    </section>
  );
}
