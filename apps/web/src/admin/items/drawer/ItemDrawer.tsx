import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemDetailResponse } from '@tony/shared';
import { api, ApiError } from '../../../lib/api';
import { undoEvents, useAutosaveGroupStatus, type AutosaveGroup } from '../../../lib/autosave';
import { fmtPct } from '../../../lib/format';
import { qk } from '../../../lib/query-keys';
import { Button } from '../../../ui/Button';
import { Drawer } from '../../../ui/Drawer';
import { StaleNotice } from '../../../ui/StaleNotice';
import { SaveIndicator } from '../../../ui/SaveIndicator';
import { useToast } from '../../../ui/Toast';
import type { OverviewZone } from '../ItemsTab';
import { useProjectContext } from '../../projects/ProjectLayout';
import { DeleteItemDialog, ItemDialog } from '../StructureDialogs';
import { HistorySection } from './HistorySection';
import { NotesSection } from './NotesSection';
import { PhotosSection } from './PhotosSection';
import { StagesSection } from './StagesSection';
import { TasksSection } from './TasksSection';
import styles from './drawer.module.css';

export type OnSaved = (events: { id: number }[]) => void;

const UNDO_MS = 10_000;

/** Aviso "Salvo · Desfazer" por 10 s; desfazer recusado mostra a mensagem da API e não mexe na tela. */
function useUndoToast(projectId: string, itemId: string): OnSaved {
  const toast = useToast();
  const qc = useQueryClient();
  return useCallback(
    (events) => {
      const ids = events.map((e) => e.id);
      toast.show({
        text: 'Salvo',
        durationMs: UNDO_MS,
        action: {
          label: 'Desfazer',
          run: () => {
            undoEvents(ids)
              .then(() =>
                Promise.all([
                  qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) }),
                  qc.invalidateQueries({ queryKey: qk.overview(projectId) }),
                ]),
              )
              .catch((e: unknown) =>
                toast.show({ text: e instanceof Error ? e.message : 'Não foi possível desfazer.', tone: 'error' }),
              );
          },
        },
      });
    },
    [toast, qc, projectId, itemId],
  );
}

interface Props {
  projectId: string;
  itemId: string;
  zones: OverviewZone[];
  group: AutosaveGroup;
  onClose(): void;
  /** Item excluído: fecha sem salvar o que estiver pendente. */
  onDeleted(): void;
  /** Sair falhou com um erro que não passa tentando de novo. */
  stuck: ApiError | null;
  onDiscard(): void;
}

export function ItemDrawer({ projectId, itemId, zones, group, onClose, onDeleted, stuck, onDiscard }: Props) {
  const q = useQuery({
    queryKey: qk.item(projectId, itemId),
    queryFn: () => api<ItemDetailResponse>(`/api/items/${itemId}`),
  });
  const { canAdmin } = useProjectContext();
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const save = useAutosaveGroupStatus(group);
  const onSaved = useUndoToast(projectId, itemId);
  // % total: o da última resposta do PATCH, até que chegue um dado mais novo do servidor.
  const [patched, setPatched] = useState<{ percent: number | null; at: number } | null>(null);
  const onItem = useCallback((s: { percent: number | null }) => setPatched({ percent: s.percent, at: Date.now() }), []);

  const item = q.data?.item;
  const zone = zones.find((z) => z.id === item?.zoneId);
  const total = patched && patched.at > q.dataUpdatedAt ? patched.percent : (item?.percent ?? null);

  let body;
  if (q.isLoading) body = <p role="status">Carregando…</p>;
  else if (q.error && !q.data) {
    body = <p role="alert">{q.error instanceof ApiError && q.error.status === 404 ? 'Item não encontrado.' : q.error.message}</p>;
  } else if (q.data && item) {
    body = (
      <>
        <StagesSection
          projectId={projectId}
          itemId={itemId}
          stages={item.stages}
          syncedAt={q.dataUpdatedAt}
          onSaved={onSaved}
          onItem={onItem}
        />
        <TasksSection projectId={projectId} itemId={itemId} tasks={q.data.tasks} syncedAt={q.dataUpdatedAt} onSaved={onSaved} />
        <PhotosSection projectId={projectId} itemId={itemId} />
        <NotesSection projectId={projectId} itemId={itemId} notes={q.data.notes} onSaved={onSaved} />
        <HistorySection projectId={projectId} itemId={itemId} />
      </>
    );
  }

  return (
    <Drawer label={item?.name ?? 'Item'} onClose={onClose}>
      <header className={styles.head}>
        <div className={styles.headRow}>
          <div>
            {item && <p className={styles.label}>{zone ? `${zone.code} · ${zone.name} · ${item.tag}` : item.tag}</p>}
            <h2>{item?.name ?? 'Item'}</h2>
          </div>
          <div className={styles.headActions}>
            {canAdmin && item && (
              <>
                <Button variant="ghost" onClick={() => setDialog('edit')}>
                  Editar item
                </Button>
                <Button variant="ghost" onClick={() => setDialog('delete')}>
                  Excluir item
                </Button>
              </>
            )}
            <Button variant="ghost" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </div>
        <div className={styles.headRow}>
          <span className={styles.total} aria-label="Total do item">
            {fmtPct(total)}
          </span>
          <SaveIndicator status={save.status} error={save.error} onRetry={group.retryAll} />
        </div>
        {stuck && save.status === 'error' && (
          <div role="alert" className={styles.stuck}>
            <span>{`Não foi possível salvar: ${stuck.message}`}</span>
            <Button variant="ghost" onClick={onDiscard}>
              Descartar e fechar
            </Button>
          </div>
        )}
        {q.error && q.data && <StaleNotice />}
      </header>
      <div className={styles.body}>{body}</div>
      {dialog === 'edit' && item && <ItemDialog projectId={projectId} zones={zones} item={item} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && item && (
        <DeleteItemDialog projectId={projectId} item={item} onClose={() => setDialog(null)} onDeleted={onDeleted} />
      )}
    </Drawer>
  );
}
