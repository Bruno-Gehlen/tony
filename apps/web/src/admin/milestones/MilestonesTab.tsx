import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatBR, type MilestoneCreate, type MilestoneUpdate, type OverviewResponse } from '@tony/shared';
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

type Milestone = OverviewResponse['milestones'][number];

const STATUS = {
  done: { label: 'Concluído', icon: '✓', tone: 'ok' },
  on_track: { label: 'No prazo', icon: '●', tone: 'neutral' },
  at_risk: { label: 'Em risco', icon: '!', tone: 'warn' },
} as const;

export function MilestonesTab() {
  const { project, canAdmin } = useProjectContext();
  const projectId = project.id;
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Milestone | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  const overview = useQuery({
    queryKey: qk.overview(projectId),
    queryFn: () => api<OverviewResponse>(`/api/projects/${projectId}/overview`),
  });
  const milestones = [...(overview.data?.milestones ?? [])].sort((a, b) => a.position - b.position);

  const del = useMutation({
    mutationFn: (id: string) => api(`/api/milestones/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
    },
    onError: (e) => {
      setDeleting(null);
      toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível excluir o marco.', tone: 'error' });
    },
  });

  return (
    <section aria-label="Marcos">
      <div className={styles.head}>
        <h2>Marcos</h2>
        {canAdmin && <Button onClick={() => setCreating(true)}>Novo marco</Button>}
      </div>
      {overview.isLoading && <p role="status">Carregando…</p>}
      {overview.error && <p role="alert" className={styles.error}>{overview.error.message}</p>}
      {overview.data && (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Marco</th>
              <th>Previsto</th>
              <th>Previsão</th>
              <th>Realizado</th>
              <th>Situação</th>
              <th>Observação</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {milestones.map((m) => (
              <MilestoneRow key={m.id} projectId={projectId} milestone={m} canAdmin={canAdmin} syncedAt={overview.dataUpdatedAt} onDelete={() => setDeleting(m)} />
            ))}
          </tbody>
        </table>
      )}
      {overview.data && milestones.length === 0 && <p className={styles.readonly}>Nenhum marco cadastrado.</p>}

      {creating && <CreateDialog projectId={projectId} onClose={() => setCreating(false)} />}
      {deleting && (
        <ConfirmDialog title="Excluir marco" confirmLabel="Excluir marco" onCancel={() => setDeleting(null)} onConfirm={() => del.mutate(deleting.id)}>
          {`O marco "${deleting.name}" sai do projeto e não pode ser recuperado.`}
        </ConfirmDialog>
      )}
    </section>
  );
}

function MilestoneRow({ projectId, milestone: m, canAdmin, syncedAt, onDelete }: { projectId: string; milestone: Milestone; canAdmin: boolean; syncedAt: number; onDelete(): void }) {
  const { auto, change, busy } = useRowSave<MilestoneUpdate>(`/api/milestones/${m.id}`, projectId);
  const [name, setName] = useState(m.name);
  const [plannedDate, setPlannedDate] = useState(m.plannedDate);
  const [forecastDate, setForecastDate] = useState(m.forecastDate ?? '');
  const [actualDate, setActualDate] = useState(m.actualDate ?? '');
  const [note, setNote] = useState(m.note);

  // Eco do tempo real: só adota o valor do servidor quando esta linha não tem salvamento em curso.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (busyRef.current) return;
    setName(m.name);
    setPlannedDate(m.plannedDate);
    setForecastDate(m.forecastDate ?? '');
    setActualDate(m.actualDate ?? '');
    setNote(m.note);
  }, [syncedAt, m.name, m.plannedDate, m.forecastDate, m.actualDate, m.note]);

  const st = STATUS[m.status];
  const fieldErrors = auto.status === 'error' && auto.error?.fields ? Object.values(auto.error.fields) : [];

  return (
    <tr>
      <td data-label="Marco">
        {canAdmin ? (
          <input
            className={styles.input}
            aria-label="Nome do marco"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim()) change({ name: e.target.value }, 'debounced');
            }}
          />
        ) : (
          <span className={styles.readonly}>{m.name}</span>
        )}
      </td>
      <td data-label="Previsto">
        {canAdmin ? (
          <input
            type="date"
            className={styles.input}
            aria-label="Data prevista"
            value={plannedDate}
            onChange={(e) => {
              setPlannedDate(e.target.value);
              if (e.target.value) change({ plannedDate: e.target.value }, 'now');
            }}
          />
        ) : (
          <span className={styles.readonly}>{formatBR(m.plannedDate)}</span>
        )}
      </td>
      <td data-label="Previsão">
        <input
          type="date"
          className={styles.input}
          aria-label="Data de previsão"
          value={forecastDate}
          onChange={(e) => {
            setForecastDate(e.target.value);
            change({ forecastDate: e.target.value || null }, 'now');
          }}
        />
      </td>
      <td data-label="Realizado">
        <input
          type="date"
          className={styles.input}
          aria-label="Data realizada"
          value={actualDate}
          onChange={(e) => {
            setActualDate(e.target.value);
            change({ actualDate: e.target.value || null }, 'now');
          }}
        />
      </td>
      <td data-label="Situação">
        <Badge tone={st.tone}>
          <span aria-hidden="true">{st.icon}&nbsp;</span>
          {st.label}
        </Badge>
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
          {canAdmin && (
            <Button variant="ghost" onClick={onDelete}>
              Excluir
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function CreateDialog({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const create = useMutation({
    mutationFn: (body: MilestoneCreate) => api(`/api/projects/${projectId}/milestones`, { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
      onClose();
    },
  });
  const fields = create.error instanceof ApiError ? (create.error.fields ?? {}) : {};
  return (
    <Dialog title="Novo marco" onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name, plannedDate });
        }}
      >
        <Field label="Nome" value={name} error={fields.name} onChange={(e) => setName(e.target.value)} required />
        <Field label="Data prevista" type="date" value={plannedDate} error={fields.plannedDate} onChange={(e) => setPlannedDate(e.target.value)} required />
        {create.error && Object.keys(fields).length === 0 && <p role="alert" className={styles.error}>{create.error.message}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={create.isPending}>
            Criar marco
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
