import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { useToast } from '../../ui/Toast';
import adminStyles from '../admin.module.css';
import styles from './planning.module.css';

interface Row {
  month: string;
  percent: string;
}

export function BaselineSection({ projectId }: { projectId: string }) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<ApiError | string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      api<void>(`/api/projects/${projectId}/baseline`, {
        method: 'PUT',
        body: { months: rows.map((r) => ({ month: r.month, percent: Number(r.percent) })) },
      }),
    onSuccess: () => {
      setError(null);
      toast.show({ text: 'Histórico salvo.', durationMs: 4000 });
    },
    onError: (e) => setError(e instanceof ApiError ? e : e.message),
  });

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  function submit() {
    const bad = rows.some((r) => !/^\d{4}-\d{2}$/.test(r.month) || r.percent === '' || Number(r.percent) < 0 || Number(r.percent) > 100);
    if (bad) return setError('Informe o mês e um percentual de 0 a 100 em cada linha.');
    save.mutate();
  }

  const apiError = error instanceof ApiError ? error : null;

  return (
    <section className={adminStyles.section} aria-labelledby="baseline-title">
      <h2 id="baseline-title">Histórico anterior à plataforma</h2>
      <p>
        Para obras que entraram já em andamento: informe o % realizado no fim de cada mês anterior, para a curva começar completa.
      </p>
      {rows.map((r, i) => (
        <div key={i} className={styles.baselineRow}>
          <Field label={`Mês ${i + 1}`} type="month" value={r.month} onChange={(e) => update(i, { month: e.target.value })} />
          <Field
            label={`% realizado do mês ${i + 1}`}
            type="number"
            min={0}
            max={100}
            step={1}
            value={r.percent}
            error={apiError?.fields?.[`months.${i}`]}
            onChange={(e) => update(i, { percent: e.target.value })}
          />
          <Button variant="ghost" aria-label={`Remover mês ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
            Remover
          </Button>
        </div>
      ))}
      {error && (
        <p role="alert" className={styles.rowError}>
          {typeof error === 'string' ? error : error.message}
        </p>
      )}
      <div className={adminStyles.rowActions}>
        <Button variant="ghost" onClick={() => setRows((rs) => [...rs, { month: '', percent: '' }])}>
          Adicionar mês
        </Button>
        <Button onClick={submit} disabled={rows.length === 0 || save.isPending}>
          Salvar histórico
        </Button>
      </div>
    </section>
  );
}
