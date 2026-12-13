import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { http, HttpResponse, server } from '../../test/msw';
import { ApiError } from './api';
import { ToastProvider } from '../ui/Toast';
import { AutosaveGroup, isRetriable, undoEvents, useAutosave, type Autosave, type GroupEntry } from './autosave';

type R = { events: { id: number }[] };

/** Promessa controlada à mão: o teste decide quando o "servidor" responde. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(save: (v: number) => Promise<R>, onSaved?: (events: { id: number }[]) => void) {
  return renderHook(() => useAutosave<number, R>(save, onSaved ? { onSaved } : undefined));
}

describe('useAutosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('agrupa mudanças em 800 ms e salva só o último valor', async () => {
    const save = vi.fn(async (_v: number) => ({ events: [{ id: 1 }] }));
    const onSaved = vi.fn();
    const { result } = setup(save, onSaved);

    act(() => result.current.schedule(65));
    await act(async () => vi.advanceTimersByTime(500));
    act(() => result.current.schedule(70));
    await act(async () => vi.advanceTimersByTime(500));
    act(() => result.current.schedule(75));
    expect(result.current.status).toBe('pending');
    await act(async () => vi.advanceTimersByTime(799));
    expect(save).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(75);
    expect(result.current.status).toBe('saved');
    expect(onSaved).toHaveBeenCalledWith([{ id: 1 }]);
  });

  it('não avisa onSaved quando a API não gerou eventos', async () => {
    const onSaved = vi.fn();
    const { result } = setup(async () => ({ events: [] }), onSaved);
    await act(async () => result.current.saveNow(60));
    expect(result.current.status).toBe('saved');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('valor que chega durante o salvamento é enviado depois, uma vez', async () => {
    const first = deferred<R>();
    const save = vi.fn((v: number) => (v === 70 ? first.promise : Promise.resolve({ events: [] })));
    const { result } = setup(save);

    act(() => result.current.saveNow(70));
    expect(result.current.status).toBe('saving');
    act(() => result.current.schedule(75));
    act(() => result.current.schedule(80));
    act(() => result.current.saveNow(85));
    await act(async () => vi.advanceTimersByTime(2000));
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve({ events: [] }));
    await act(async () => vi.advanceTimersByTime(2000));
    expect(save.mock.calls.map((c) => c[0])).toEqual([70, 85]);
    expect(result.current.status).toBe('saved');
  });

  it('erro mantém o valor e retry reenvia o mesmo', async () => {
    const netErr = new ApiError(0, 'network', 'Sem conexão. Verifique a internet e tente de novo.');
    const save = vi
      .fn<(v: number) => Promise<R>>()
      .mockRejectedValueOnce(netErr)
      .mockResolvedValueOnce({ events: [{ id: 9 }] });
    const { result } = setup(save);

    act(() => result.current.schedule(75));
    await act(async () => vi.advanceTimersByTime(800));
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe(netErr);

    await act(async () => result.current.retry());
    expect(save.mock.calls.map((c) => c[0])).toEqual([75, 75]);
    expect(result.current.status).toBe('saved');
    expect(result.current.error).toBeNull();
  });

  it('flush salva o pendente na hora', async () => {
    const save = vi.fn(async (_v: number) => ({ events: [] }));
    const { result } = setup(save);

    act(() => result.current.schedule(75));
    await act(async () => {
      await result.current.flush();
    });
    expect(save).toHaveBeenCalledWith(75);
    expect(result.current.status).toBe('saved');
    // O timer antigo não reenvia.
    await act(async () => vi.advanceTimersByTime(2000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('flush rejeita quando o salvamento falha', async () => {
    const netErr = new ApiError(0, 'network', 'Sem conexão.');
    const { result } = setup(() => Promise.reject(netErr));
    act(() => result.current.schedule(75));
    let caught: unknown;
    await act(async () => {
      await result.current.flush().catch((e: unknown) => (caught = e));
    });
    expect(caught).toBe(netErr);
    expect(result.current.status).toBe('error');
  });

  it('flush sem nada pendente resolve sem salvar', async () => {
    const save = vi.fn(async (_v: number) => ({ events: [] }));
    const { result } = setup(save);
    await act(async () => {
      await result.current.flush();
    });
    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('desmontar com valor pendente salva na hora', async () => {
    const save = vi.fn(async (_v: number) => ({ events: [] }));
    const { result, unmount } = setup(save);
    act(() => result.current.schedule(75));
    unmount();
    expect(save).toHaveBeenCalledWith(75);
  });
});

describe('useAutosave ao desmontar', () => {
  it('reenvia o valor que já estava em erro e mostra "Não salvo: …" se falhar de novo', async () => {
    const err = new ApiError(400, 'validation', 'Use um valor entre 0 e 100.');
    const save = vi.fn((_v: number) => Promise.reject(err));
    let api: Autosave<number> | null = null;
    function Child() {
      api = useAutosave<number, R>(save);
      return null;
    }
    const { rerender } = render(
      <ToastProvider>
        <Child />
      </ToastProvider>,
    );
    await act(async () => api!.saveNow(75));
    expect(api!.status).toBe('error');
    rerender(<ToastProvider>{null}</ToastProvider>);
    expect(save.mock.calls.map((c) => c[0])).toEqual([75, 75]);
    await act(async () => {});
    expect(screen.getByText('Não salvo: Use um valor entre 0 e 100.')).toBeInTheDocument();
  });

  it('falha do salvamento ao desmontar chama onLost com o erro', async () => {
    const err = new ApiError(0, 'network', 'Sem conexão.');
    const onLost = vi.fn();
    const { result, unmount } = renderHook(() => useAutosave<number, R>(() => Promise.reject(err), { onLost }));
    act(() => result.current.schedule(75));
    unmount();
    await vi.waitFor(() => expect(onLost).toHaveBeenCalledWith(err));
  });

  it('discard esquece o pendente: desmontar não salva', async () => {
    const save = vi.fn(async (_v: number) => ({ events: [] }));
    const { result, unmount } = renderHook(() => useAutosave<number, R>(save));
    act(() => result.current.schedule(75));
    act(() => result.current.discard());
    expect(result.current.status).toBe('idle');
    unmount();
    await new Promise((r) => setTimeout(r, 900));
    expect(save).not.toHaveBeenCalled();
  });
});

describe('AutosaveGroup', () => {
  const entry = (over: Partial<GroupEntry> = {}): GroupEntry => ({
    status: 'idle',
    error: null,
    flush: vi.fn(async () => {}),
    retry: vi.fn(),
    discard: vi.fn(),
    ...over,
  });

  it('soma o estado de entradas de qualquer tipo (ex.: a fila de fotos) e flushAll rejeita com o erro', async () => {
    const g = new AutosaveGroup();
    const err = new ApiError(500, 'x', 'Falha ao confirmar.');
    g.set({}, entry({ status: 'saved' }));
    g.set({}, entry({ status: 'saving' }));
    expect(g.getSnapshot().status).toBe('saving');
    g.set({}, entry({ status: 'error', error: err, flush: () => Promise.reject(err) }));
    expect(g.getSnapshot()).toEqual({ status: 'error', error: err });
    await expect(g.flushAll()).rejects.toBe(err);
  });

  it('discardAll descarta todas as entradas', () => {
    const g = new AutosaveGroup();
    const a = entry({ status: 'pending' });
    const b = entry({ status: 'error' });
    g.set({}, a);
    g.set({}, b);
    g.discardAll();
    expect(a.discard).toHaveBeenCalled();
    expect(b.discard).toHaveBeenCalled();
  });
});

describe('isRetriable', () => {
  it('rede, 408, 429 e 5xx podem ser tentados de novo; os demais 4xx não', () => {
    for (const s of [0, 408, 429, 500, 503]) expect(isRetriable(new ApiError(s, 'x', 'x'))).toBe(true);
    for (const s of [400, 403, 404, 409, 422]) expect(isRetriable(new ApiError(s, 'x', 'x'))).toBe(false);
  });
});

describe('undoEvents', () => {
  it('desfaz em ordem inversa', async () => {
    const calls: string[] = [];
    server.use(
      http.post('/api/events/:id/undo', ({ params, request }) => {
        calls.push(`${params.id}:${request.headers.get('X-Requested-With')}`);
        return HttpResponse.json({ events: [] });
      }),
    );
    await undoEvents([4, 5, 6]);
    expect(calls).toEqual(['6:tony', '5:tony', '4:tony']);
  });

  it('para no primeiro 409 e lança o ApiError', async () => {
    const calls: string[] = [];
    server.use(
      http.post('/api/events/:id/undo', ({ params }) => {
        calls.push(String(params.id));
        if (params.id === '5') {
          return HttpResponse.json(
            { error: { code: 'undo_expired', message: 'O prazo para desfazer passou. Use o histórico.' } },
            { status: 409 },
          );
        }
        return HttpResponse.json({ events: [] });
      }),
    );
    const err = await undoEvents([4, 5, 6]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('undo_expired');
    expect(calls).toEqual(['6', '5']);
  });
});
