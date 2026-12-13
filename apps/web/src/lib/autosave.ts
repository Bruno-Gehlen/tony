import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useOptionalToast } from '../ui/Toast';
import { api, ApiError } from './api';

export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface AutosaveOptions {
  /** Espera depois da última mudança em `schedule` (padrão 800 ms). */
  delayMs?: number;
  /** Chamado em todo sucesso que gerou eventos (para o aviso "Salvo · Desfazer"). */
  onSaved?: (events: { id: number }[]) => void;
  /** Salvamento feito ao desmontar que falhou (padrão: aviso "Não salvo: …"). */
  onLost?: (error: ApiError) => void;
}

export interface Autosave<V> {
  schedule(v: V): void;
  saveNow(v: V): void;
  flush(): Promise<void>;
  retry(): void;
  /** Esquece o que não foi salvo (ex.: o item foi excluído). */
  discard(): void;
  status: AutosaveStatus;
  error: ApiError | null;
}

const DEFAULT_DELAY_MS = 800;

export function asApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError(0, 'error', e instanceof Error ? e.message : 'Erro ao salvar.');
}

/** Falha que pode passar tentando de novo: rede, 408, 429 e 5xx. Os demais 4xx não. */
export function isRetriable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}

/**
 * Salvamento na hora: um salvamento por vez; o valor que chega durante um envio
 * fica guardado (só o último) e sai logo depois. Em erro, o último valor fica
 * guardado para `retry` e para `flush`. Desmontar com valor pendente (ou em erro)
 * salva na hora; se falhar, `onLost` avisa.
 */
export function useAutosave<V, R extends { events: { id: number }[] }>(
  save: (v: V) => Promise<R>,
  opts: AutosaveOptions = {},
): Autosave<V> {
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const saveRef = useRef(save);
  saveRef.current = save;
  const onSavedRef = useRef(opts.onSaved);
  onSavedRef.current = opts.onSaved;
  const delayRef = useRef(delayMs);
  delayRef.current = delayMs;
  const toast = useOptionalToast();
  const onLostRef = useRef<(e: ApiError) => void>(() => {});
  onLostRef.current = opts.onLost ?? ((e) => toast?.show({ text: `Não salvo: ${e.message}`, tone: 'error' }));

  const [view, setView] = useState<{ status: AutosaveStatus; error: ApiError | null }>({ status: 'idle', error: null });
  const s = useRef({
    timer: null as ReturnType<typeof setTimeout> | null,
    pending: null as { v: V } | null,
    last: null as { v: V } | null,
    inflight: null as Promise<void> | null,
    status: 'idle' as AutosaveStatus,
    error: null as ApiError | null,
    mounted: true,
    /** Muda em `discard`: o resultado de um envio anterior deixa de valer. */
    gen: 0,
  }).current;

  const setStatus = useCallback(
    (status: AutosaveStatus, error: ApiError | null = null) => {
      s.status = status;
      s.error = error;
      if (s.mounted) setView({ status, error });
    },
    [s],
  );

  const run = useCallback(() => {
    if (s.timer) {
      clearTimeout(s.timer);
      s.timer = null;
    }
    if (s.inflight || !s.pending) return;
    const { v } = s.pending;
    s.pending = null;
    s.last = { v };
    setStatus('saving');
    const gen = s.gen;
    s.inflight = (async () => {
      try {
        const res = await saveRef.current(v);
        s.inflight = null;
        if (gen !== s.gen) {
          // Descartado durante o envio: só segue o que chegou depois.
          if (s.pending) run();
          return;
        }
        if (res.events.length > 0) onSavedRef.current?.(res.events);
        if (s.pending) run();
        else setStatus('saved');
      } catch (e) {
        s.inflight = null;
        if (gen !== s.gen) {
          // Descartado durante o envio: só segue o que chegou depois.
          if (s.pending) run();
          return;
        }
        // O valor não salvo mais recente é o que `retry` reenvia.
        if (s.pending) {
          s.last = s.pending;
          s.pending = null;
        }
        setStatus('error', asApiError(e));
      }
    })();
  }, [s, setStatus]);

  const schedule = useCallback(
    (v: V) => {
      s.pending = { v };
      if (s.timer) clearTimeout(s.timer);
      s.timer = setTimeout(run, delayRef.current);
      if (!s.inflight) setStatus('pending');
    },
    [s, run, setStatus],
  );

  const saveNow = useCallback(
    (v: V) => {
      s.pending = { v };
      run();
    },
    [s, run],
  );

  const retry = useCallback(() => {
    if (!s.pending && s.last) s.pending = s.last;
    run();
  }, [s, run]);

  const flush = useCallback(async () => {
    if (!s.pending && s.status === 'error' && s.last) s.pending = s.last;
    run();
    while (s.inflight) await s.inflight;
    if (s.status === 'error') throw s.error;
  }, [s, run]);

  const discard = useCallback(() => {
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    s.pending = null;
    s.last = null;
    s.gen += 1;
    setStatus('idle');
  }, [s, setStatus]);

  useEffect(() => {
    s.mounted = true;
    return () => {
      s.mounted = false;
      if (!s.pending && s.status === 'error' && s.last) s.pending = s.last;
      if (!s.pending) return;
      run();
      void (async () => {
        while (s.inflight) await s.inflight;
        if (s.status === 'error' && s.error) onLostRef.current(s.error);
      })();
    };
  }, [s, run]);

  useGroupEntry({ status: view.status, error: view.error, flush, retry, discard });

  return { schedule, saveNow, flush, retry, discard, status: view.status, error: view.error };
}

/** Registra uma entrada no grupo da tela (a gaveta), se houver um. */
export function useGroupEntry(entry: GroupEntry): void {
  const group = useContext(AutosaveGroupContext);
  const key = useRef({}).current;
  const { status, error, flush, retry, discard } = entry;
  useEffect(() => {
    group?.set(key, { status, error, flush, retry, discard });
  }, [group, key, status, error, flush, retry, discard]);
  useEffect(() => () => group?.delete(key), [group, key]);
}

/** Desfaz os eventos em ordem inversa; no primeiro erro (409/403) para e lança o `ApiError`. */
export async function undoEvents(ids: number[]): Promise<void> {
  for (const id of [...ids].reverse()) {
    await api(`/api/events/${id}/undo`, { method: 'POST' });
  }
}

export interface GroupEntry {
  status: AutosaveStatus;
  error: ApiError | null;
  /** Salva o que estiver pendente (ou em erro); rejeita se falhar. */
  flush(): Promise<void>;
  retry(): void;
  discard(): void;
}

export interface GroupSnapshot {
  status: AutosaveStatus;
  error: ApiError | null;
}

/**
 * Reúne os autosaves de uma tela (a gaveta do item) e a fila de fotos: estado somado
 * para um único indicador, `flushAll` antes de sair, `retryAll` e `discardAll`.
 */
export class AutosaveGroup {
  private entries = new Map<object, GroupEntry>();
  private listeners = new Set<() => void>();
  private snap: GroupSnapshot = { status: 'idle', error: null };

  set(key: object, entry: GroupEntry): void {
    this.entries.set(key, entry);
    this.emit();
  }

  delete(key: object): void {
    if (this.entries.delete(key)) this.emit();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): GroupSnapshot => this.snap;

  /** Salva tudo o que estiver pendente; rejeita se algum salvamento falhar. */
  flushAll = async (): Promise<void> => {
    const results = await Promise.allSettled([...this.entries.values()].map((e) => e.flush()));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) throw failed.reason;
  };

  retryAll = (): void => {
    for (const e of this.entries.values()) if (e.status === 'error') e.retry();
  };

  /** Esquece tudo o que não foi salvo (o item foi excluído). */
  discardAll = (): void => {
    for (const e of this.entries.values()) e.discard();
  };

  private emit(): void {
    const all = [...this.entries.values()];
    const errored = all.find((e) => e.status === 'error');
    let next: GroupSnapshot;
    if (errored) next = { status: 'error', error: errored.error };
    else if (all.some((e) => e.status === 'saving')) next = { status: 'saving', error: null };
    else if (all.some((e) => e.status === 'pending')) next = { status: 'pending', error: null };
    else if (all.some((e) => e.status === 'saved')) next = { status: 'saved', error: null };
    else next = { status: 'idle', error: null };
    if (next.status === this.snap.status && next.error === this.snap.error) return;
    this.snap = next;
    for (const fn of this.listeners) fn();
  }
}

export const AutosaveGroupContext = createContext<AutosaveGroup | null>(null);

export function useAutosaveGroupStatus(group: AutosaveGroup): GroupSnapshot {
  return useSyncExternalStore(group.subscribe, group.getSnapshot, group.getSnapshot);
}
