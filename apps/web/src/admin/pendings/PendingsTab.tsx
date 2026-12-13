import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OverviewResponse, PendingCreate, PendingUpdate } from '@tony/shared';
import { api, ApiError } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { SaveIndicator } from '../../ui/SaveIndicator';
import { useToast } from '../../ui/Toast';
import { useProjectContext } from '../projects/ProjectLayout';
import { useRowSave } from '../use-row-save';
import styles from '../records.module.css';

type Pending = OverviewResponse['pendings'][number];

/** Abertas primeiro, por prazo. */
function sortPendings(list: Pending[]): Pending[] {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    return a.dueDate.localeCompare(b.dueDate);
  });
}

export function PendingsTab() {
  const { project } = useProjectContext();
  const projectId = project.id;
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Pending | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  const overview = useQuery({
    queryKey: qk.overview(projectId),
    queryFn: () => api<OverviewResponse>(`/api/projects/${projectId}/overview`),
  });
  const pendings = sortPendings(overview.data?.pendings ?? []);

  const del = useMutation({
    mutationFn: (id: string) => api(`/api/pendings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
    },
    onError: (e) => {
      setDeleting(null);
      toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível excluir a pendência.', tone: 'error' });
    },
  });

  return (
    <section aria-label="Pendências do cliente">
      <div className={styles.head}>
        <h2>Pendências do cliente</h2>
        <Button onClick={() => setCreating(true)}>Nova pendência</Button>
      </div>
      {overview.isLoading && <p role="status">Carregando…</p>}
      {overview.error && <p role="alert" className={styles.error}>{overview.error.message}</p>}
      {overview.data && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Título</th>
              <th>Responsável</th>
              <th>Prazo</th>
              <th>Situação</th>
              <th>Observação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pendings.map((p) => (
              <PendingRow key={p.id} projectId={projectId} pending={p} syncedAt={overview.dataUpdatedAt} onDelete={() => setDeleting(p)} />
            ))}
          </tbody>
        </table>
      )}
      {overview.data && pendings.length === 0 && <p className={styles.readonly}>Nenhuma pendência do cliente.</p>}

      {creating && <CreateDialog projectId={projectId} onClose={() => setCreating(false)} />}
      {deleting && (
        <ConfirmDialog title="Excluir pendência" confirmLabel="Excluir pendência" onCancel={() => setDeleting(null)} onConfirm={() => del.mutate(deleting.id)}>
          {`A pendência "${deleting.title}" sai do projeto e não pode ser recuperada.`}
        </ConfirmDialog>
      )}
    </section>
  );
}

function PendingRow({ projectId, pending: p, syncedAt, onDelete }: { projectId: string; pending: Pending; syncedAt: number; onDelete(): void }) {
  const { auto, change, busy } = useRowSave<PendingUpdate>(`/api/pendings/${p.id}`, projectId);
  const [title, setTitle] = useState(p.title);
  const [owner, setOwner] = useState(p.owner);
  const [dueDate, setDueDate] = useState(p.dueDate);
  const [status, setStatus] = useState(p.status);
  const [note, setNote] = useState(p.note);

  // Eco do tempo real: só adota o valor do servidor quando esta linha não tem salvamento em curso.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (busyRef.current) return;
    setTitle(p.title);
    setOwner(p.owner);
    setDueDate(p.dueDate);
    setStatus(p.status);
    setNote(p.note);
  }, [syncedAt, p.title, p.owner, p.dueDate, p.status, p.note]);

  const fieldErrors = auto.status === 'error' && auto.error?.fields ? Object.values(auto.error.fields) : [];
  const open = status === 'open';

  return (
    <tr>
      <td data-label="Título">
        <input
          className={styles.input}
          aria-label="Título"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (e.target.value.trim()) change({ title: e.target.value }, 'debounced');
          }}
        />
      </td>
      <td data-label="Responsável">
        <input
          className={styles.input}
          aria-label="Responsável"
          value={owner}
          onChange={(e) => {
            setOwner(e.target.value);
            if (e.target.value.trim()) change({ owner: e.target.value }, 'debounced');
          }}
        />
      </td>
      <td data-label="Prazo">
        <input
          type="date"
          className={styles.input}
          aria-label="Prazo"
          value={dueDate}
          onChange={(e) => {
            setDueDate(e.target.value);
            if (e.target.value) change({ dueDate: e.target.value }, 'now');
          }}
        />
      </td>
      <td data-label="Situação">
        <div className={styles.status}>
          <Badge tone={open ? 'neutral' : 'ok'}>
            <span aria-hidden="true">{open ? '○' : '✓'}&nbsp;</span>
            {open ? 'Aberta' : 'Concluída'}
          </Badge>
          {open && p.overdue && (
            <Badge tone="bad">
              <span aria-hidden="true">▲&nbsp;</span>vencida
            </Badge>
          )}
          {open && !p.overdue && p.dueSoon && (
            <Badge tone="warn">
              <span aria-hidden="true">!&nbsp;</span>vence em breve
            </Badge>
          )}
          <label className={styles.check}>
            <input
              type="checkbox"
              aria-label="Concluída"
              checked={!open}
              onChange={(e) => {
                const next = e.target.checked ? 'done' : 'open';
                setStatus(next);
                change({ status: next }, 'now');
              }}
            />
          </label>
        </div>
      </td>
      <td data-label="Observação">
        <input
          className={styles.input}
          aria-label="Observação"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            change({ note: e.target.value }, 'debounced');
          }}
        />
        {fieldErrors.map((msg) => (
          <p key={msg} className={styles.error}>
            {msg}
          </p>
        ))}
      </td>
      <td>
        <div className={styles.rowEnd}>
          <SaveIndicator status={auto.status} error={auto.error} onRetry={auto.retry} />
          <Button variant="ghost" onClick={onDelete}>
            Excluir
          </Button>
        </div>
      </td>
    </tr>
  );
}

function CreateDialog({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [dueDate, setDueDate] = useState('');
  const create = useMutation({
    mutationFn: (body: PendingCreate) => api(`/api/projects/${projectId}/pendings`, { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
      onClose();
    },
  });
  const fields = create.error instanceof ApiError ? (create.error.fields ?? {}) : {};
  return (
    <Dialog title="Nova pendência" onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ title, owner, dueDate });
        }}
      >
        <Field label="Título" value={title} error={fields.title} onChange={(e) => setTitle(e.target.value)} required />
        <Field label="Responsável" value={owner} error={fields.owner} onChange={(e) => setOwner(e.target.value)} required />
        <Field label="Prazo" type="date" value={dueDate} error={fields.dueDate} onChange={(e) => setDueDate(e.target.value)} required />
        {create.error && Object.keys(fields).length === 0 && <p role="alert" className={styles.error}>{create.error.message}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={create.isPending}>
            Criar pendência
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
