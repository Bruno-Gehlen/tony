import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatBR, todayInSaoPaulo, type EventsResponse, type ItemDetailResponse, type TaskResponse } from '@tony/shared';
import type { z } from 'zod';
import { api } from '../../../lib/api';
import { useAutosave } from '../../../lib/autosave';
import { qk } from '../../../lib/query-keys';
import { ConfirmDialog } from '../../../ui/ConfirmDialog';
import { useToast } from '../../../ui/Toast';
import type { OnSaved } from './ItemDrawer';
import styles from './drawer.module.css';

type TaskResult = z.infer<typeof TaskResponse>;
type EventsResult = z.infer<typeof EventsResponse>;
type Tasks = ItemDetailResponse['tasks'];

interface Props {
  projectId: string;
  itemId: string;
  tasks: Tasks;
  syncedAt: number;
  onSaved: OnSaved;
}

/** Depois de qualquer mudança de tarefa: a lista (e o feed do overview) vêm do servidor. */
function useRefresh(projectId: string, itemId: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) });
    void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
  };
}

const patchTask = (id: string, body: { done?: boolean; text?: string }) =>
  api<TaskResult>(`/api/tasks/${id}`, { method: 'PATCH', body });

export function TasksSection({ projectId, itemId, tasks, syncedAt, onSaved }: Props) {
  const refresh = useRefresh(projectId, itemId);
  const [text, setText] = useState('');
  const create = useMutation({
    mutationFn: (t: string) => api<TaskResult>(`/api/items/${itemId}/tasks`, { method: 'POST', body: { text: t } }),
    onSuccess: (res) => {
      setText('');
      if (res.events.length > 0) onSaved(res.events);
      refresh();
    },
  });
  const createError = create.error ? ((create.error as { fields?: Record<string, string> }).fields?.text ?? create.error.message) : null;

  return (
    <>
      <section className={styles.section} aria-labelledby="gaveta-falta">
        <h3 id="gaveta-falta" className={styles.label}>
          O que falta · marque quando concluir
        </h3>
        <ul className={styles.tasks}>
          {tasks.todo.map((t) => (
            <TodoRow key={t.id} task={t} syncedAt={syncedAt} onSaved={onSaved} refresh={refresh} />
          ))}
        </ul>
        <input
          className={styles.input}
          aria-label="Nova tarefa"
          placeholder="Nova tarefa…"
          value={text}
          disabled={create.isPending}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) {
              e.preventDefault();
              create.mutate(text.trim());
            }
          }}
        />
        {createError && <p className={styles.error}>{createError}</p>}
      </section>
      <section className={styles.section} aria-labelledby="gaveta-feito">
        <h3 id="gaveta-feito" className={styles.label}>
          Já feito
        </h3>
        <ul className={styles.tasks}>
          {tasks.done.map((t) => (
            <DoneRow key={t.id} task={t} onSaved={onSaved} refresh={refresh} />
          ))}
        </ul>
      </section>
    </>
  );
}

interface RowProps {
  onSaved: OnSaved;
  refresh(): void;
}

function TodoRow({ task, syncedAt, onSaved, refresh }: RowProps & { task: Tasks['todo'][number]; syncedAt: number }) {
  const toast = useToast();
  const [text, setText] = useState(task.text);
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const after = async (res: TaskResult) => {
    refresh();
    return res;
  };
  const textAuto = useAutosave((t: string) => patchTask(task.id, { text: t }).then(after), { onSaved });
  const doneAuto = useAutosave((done: boolean) => patchTask(task.id, { done }).then(after), { onSaved });

  const busyRef = useRef(false);
  busyRef.current = textAuto.status === 'pending' || textAuto.status === 'saving' || textAuto.status === 'error';
  const textRef = useRef(text);
  textRef.current = text;
  const focused = useRef(false);
  // Eco do servidor: não mexe no campo em uso nem quando só difere por espaços nas pontas (o servidor guarda sem eles).
  useEffect(() => {
    if (busyRef.current || focused.current || textRef.current.trim() === task.text) return;
    setText(task.text);
  }, [syncedAt, task.text]);

  const remove = useMutation({
    mutationFn: () => api<EventsResult>(`/api/tasks/${task.id}`, { method: 'DELETE' }),
    onSuccess: (res) => {
      if (res.events.length > 0) onSaved(res.events);
      refresh();
    },
    onError: (e) => toast.show({ text: e.message, tone: 'error' }),
  });

  return (
    <li className={styles.task}>
      <label className={styles.check}>
        <input
          type="checkbox"
          aria-label={`Concluir: ${task.text}`}
          checked={checked}
          onChange={(e) => {
            setChecked(e.target.checked);
            doneAuto.saveNow(e.target.checked);
          }}
        />
      </label>
      <input
        className={styles.taskText}
        aria-label={`Texto da tarefa: ${task.text}`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value.trim()) textAuto.schedule(e.target.value.trim());
        }}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          if (!text.trim()) setText(task.text);
        }}
      />
      <button type="button" className={styles.iconButton} aria-label={`Excluir tarefa: ${task.text}`} onClick={() => setConfirming(true)}>
        ✕
      </button>
      {confirming && (
        <ConfirmDialog
          title="Excluir tarefa"
          confirmLabel="Excluir"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            remove.mutate();
          }}
        >
          {`"${task.text}" sai da lista do que falta.`}
        </ConfirmDialog>
      )}
    </li>
  );
}

function DoneRow({ task, onSaved, refresh }: RowProps & { task: Tasks['done'][number] }) {
  const [checked, setChecked] = useState(true);
  const auto = useAutosave(
    (done: boolean) =>
      patchTask(task.id, { done }).then((res) => {
        refresh();
        return res;
      }),
    { onSaved },
  );
  const date = task.doneAt ? formatBR(todayInSaoPaulo(new Date(task.doneAt))) : null;
  const meta = [task.doneBy ? `por ${task.doneBy.name}` : null, date].filter(Boolean).join(' · ');

  return (
    <li className={styles.task}>
      <label className={styles.check}>
        <input
          type="checkbox"
          aria-label={`Reabrir: ${task.text}`}
          checked={checked}
          onChange={(e) => {
            setChecked(e.target.checked);
            auto.saveNow(e.target.checked);
          }}
        />
      </label>
      <span className={styles.taskDone}>
        <span>{task.text}</span>
        {meta && <span className={styles.hint}>{meta}</span>}
      </span>
    </li>
  );
}
