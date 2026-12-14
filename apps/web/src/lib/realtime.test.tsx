import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { FakeEventSource } from '../../test/setup';
import { invalidationFor, useProjectStream } from './realtime';
import { qk } from './query-keys';

const P = 'p1';

describe('invalidationFor', () => {
  const cases: [string, string | undefined, readonly (readonly unknown[])[]][] = [
    ['item', 'i1', [qk.overview(P), qk.item(P, 'i1'), qk.history(P, 'i1'), qk.curve(P), qk.feed(P)]],
    ['feed', undefined, [qk.overview(P), qk.feed(P)]],
    ['milestones', undefined, [qk.overview(P), qk.curve(P)]],
    ['pendings', undefined, [qk.overview(P), qk.curve(P)]],
    ['photos', 'i1', [qk.overview(P), qk.photos(P), qk.item(P, 'i1')]],
    ['photos', undefined, [qk.overview(P), qk.photos(P)]],
    ['documents', undefined, [qk.documents(P)]],
    ['structure', undefined, [qk.project(P)]],
    ['project', undefined, [qk.project(P)]],
    ['algo-novo', undefined, [qk.project(P)]],
  ];
  it.each(cases)('mapeia %s (%s)', (type, itemId, expected) => {
    expect(invalidationFor(P, { type, itemId })).toEqual(expected);
  });
  it('item sem itemId invalida overview, curva e feed', () => {
    expect(invalidationFor(P, { type: 'item' })).toEqual([qk.overview(P), qk.curve(P), qk.feed(P)]);
  });
  it('qk.photoList fica sob o prefixo de qk.photos (o tempo real pega)', () => {
    const key = qk.photoList(P, { itemId: 'i1' });
    expect(key).toEqual(['project', P, 'photos', 'list', { itemId: 'i1' }]);
    expect(key.slice(0, qk.photos(P).length)).toEqual(qk.photos(P));
  });
});

function setup() {
  const qc = new QueryClient();
  const calls: (readonly unknown[])[] = [];
  qc.invalidateQueries = ((f: { queryKey: readonly unknown[] }) => {
    calls.push(f.queryKey);
    return Promise.resolve();
  }) as typeof qc.invalidateQueries;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useProjectStream(P), { wrapper });
  return { calls, ...hook };
}

describe('useProjectStream', () => {
  it('abre o stream do projeto', () => {
    setup();
    expect(FakeEventSource.last.url).toBe(`/api/projects/${P}/stream`);
  });

  it('change de item invalida overview, item, history daquele item, curva e feed', () => {
    const { calls } = setup();
    act(() => FakeEventSource.last.emit('change', { type: 'item', itemId: 'i1' }));
    expect(calls).toEqual([qk.overview(P), qk.item(P, 'i1'), qk.history(P, 'i1'), qk.curve(P), qk.feed(P)]);
  });

  it('reconexão (segundo ready) invalida tudo do projeto; o primeiro ready não', () => {
    const { calls } = setup();
    act(() => FakeEventSource.last.emit('ready'));
    expect(calls).toEqual([]);
    act(() => FakeEventSource.last.emit('ready'));
    expect(calls).toEqual([qk.project(P)]);
  });

  it('connected: verdadeiro de início, falso no erro, verdadeiro de novo no ready', () => {
    const { result } = setup();
    expect(result.current.connected).toBe(true);
    act(() => FakeEventSource.last.emitError());
    expect(result.current.connected).toBe(false);
    act(() => FakeEventSource.last.emit('ready'));
    expect(result.current.connected).toBe(true);
  });

  it('fecha o EventSource ao desmontar', () => {
    const { unmount } = setup();
    const es = FakeEventSource.last;
    unmount();
    expect(es.closed).toBe(true);
  });
});
