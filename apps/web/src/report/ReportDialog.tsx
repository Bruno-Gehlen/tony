import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReportPeriodsResponse } from '@tony/shared';
import { api, NETWORK_MESSAGE } from '../lib/api';
import { qk } from '../lib/query-keys';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import styles from '../ui/ui.module.css';

const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** 'AAAA-MM' → 'novembro de 2026'. */
function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return monthFmt.format(new Date(Date.UTC(y!, m! - 1, 1)));
}

function filenameFrom(header: string | null): string {
  const m = header?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return m?.[1] ? decodeURIComponent(m[1]) : 'relatorio.pdf';
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json.error?.message) return json.error.message;
  } catch {
    // corpo não era JSON
  }
  return `Erro ${res.status}.`;
}

export function ReportDialog({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const q = useQuery({
    queryKey: qk.reportPeriods(projectId),
    queryFn: () => api<ReportPeriodsResponse>(`/api/projects/${projectId}/report/periods`),
  });
  const [mode, setMode] = useState<'mes' | 'inicio'>('mes');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const month = picked ?? q.data?.default ?? '';
  const periodo = mode === 'inicio' ? 'inicio' : month;

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      let res: Response;
      try {
        res = await fetch(`/api/projects/${projectId}/report.pdf?periodo=${encodeURIComponent(periodo)}`, {
          credentials: 'include',
        });
      } catch {
        setError(NETWORK_MESSAGE);
        return;
      }
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filenameFrom(res.headers.get('Content-Disposition'));
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Alguns navegadores começam o download depois do clique: liberar o blob na hora pode cancelá-lo.
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      onClose();
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Relatório PDF" onClose={onClose}>
      {q.isLoading && <p role="status">Carregando…</p>}
      {q.error && <p role="alert">{q.error.message}</p>}
      {q.data && (
        <>
          <div className={styles.field}>
            <label className={styles.check}>
              <input type="radio" name="periodo-tipo" checked={mode === 'mes'} onChange={() => setMode('mes')} />
              Mês
            </label>
            <select
              aria-label="Mês do relatório"
              value={month}
              disabled={mode !== 'mes'}
              onChange={(e) => setPicked(e.target.value)}
            >
              {q.data.months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.check}>
              <input type="radio" name="periodo-tipo" checked={mode === 'inicio'} onChange={() => setMode('inicio')} />
              Desde o início (até hoje)
            </label>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={generate} disabled={busy || !q.data || !periodo}>
          {busy ? 'Gerando…' : 'Gerar PDF'}
        </Button>
      </div>
    </Dialog>
  );
}
