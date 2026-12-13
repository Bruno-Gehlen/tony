import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAutosave, type Autosave } from '../lib/autosave';
import { qk } from '../lib/query-keys';

export interface RowSave<P extends object> {
  auto: Autosave<P>;
  /** Campo mexido: espera 800 ms (texto) ou salva no ato (data, caixa de seleção). */
  change(patch: Partial<P>, when: 'debounced' | 'now'): void;
  /** Com edição pendente, salvando ou não salva, a linha mantém o que está na tela. */
  busy: boolean;
}

/**
 * Autosave de uma linha (marco ou pendência): só os campos mexidos vão no PATCH e saem
 * de `dirty` quando o servidor confirma aquele valor. Esses PATCH não geram eventos.
 */
export function useRowSave<P extends object>(url: string, projectId: string): RowSave<P> {
  const qc = useQueryClient();
  const dirty = useRef<Partial<P>>({});
  const auto = useAutosave(async (patch: Partial<P>) => {
    await api(url, { method: 'PATCH', body: patch });
    for (const k of Object.keys(patch) as (keyof P)[]) {
      if (dirty.current[k] === patch[k]) delete dirty.current[k];
    }
    void qc.invalidateQueries({ queryKey: qk.overview(projectId) });
    return { events: [] as { id: number }[] };
  });
  const change = (patch: Partial<P>, when: 'debounced' | 'now') => {
    Object.assign(dirty.current, patch);
    if (when === 'now') auto.saveNow({ ...dirty.current });
    else auto.schedule({ ...dirty.current });
  };
  const busy = auto.status === 'pending' || auto.status === 'saving' || auto.status === 'error';
  return { auto, change, busy };
}
