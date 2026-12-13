import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HistoryRowOut } from '@tony/shared';
import { http, HttpResponse, server } from '../../../../test/msw';
import { renderItemsPanel } from '../../../../test/panel';
import { itemDetailFixture, leaderUser } from '../../../../test/fixtures';

const at = new Date(Date.now() - 5 * 60_000).toISOString();

const rows: HistoryRowOut[] = [
  { id: 30, at, user: { id: 'u1', name: 'Líder Demo' }, entity: 'stage', field: 'percent', label: 'Montagem em campo · %', before: 75, after: 60, revertsEventId: 29 },
  { id: 29, at, user: { id: 'u1', name: 'Líder Demo' }, entity: 'stage', field: 'percent', label: 'Montagem em campo · %', before: 60, after: 75, revertsEventId: null },
  { id: 28, at, user: { id: 'u2', name: 'Outro Líder' }, entity: 'stage', field: 'forecastEnd', label: 'Testes · previsão', before: '2027-01-20', after: '2027-01-25', revertsEventId: null },
  { id: 27, at, user: { id: 'u2', name: 'Outro Líder' }, entity: 'task', field: 'done', label: 'Tarefa · Escada de acesso', before: false, after: true, revertsEventId: null },
  { id: 26, at, user: { id: 'u2', name: 'Outro Líder' }, entity: 'note', field: 'created', label: 'Nota · bom dia', before: null, after: 'bom dia', revertsEventId: null },
];

describe('Histórico na gaveta', () => {
  it('mostra quem, quando e antes → depois formatado', async () => {
    const user = userEvent.setup();
    renderItemsPanel(leaderUser);
    server.use(http.get('/api/items/:id/history', () => HttpResponse.json({ history: rows })));
    await user.click(await screen.findByText('Histórico'));
    const list = await screen.findByRole('list', { name: 'Histórico do item' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[1]).toHaveTextContent('há 5 min · Líder Demo');
    expect(items[1]).toHaveTextContent('Montagem em campo · %');
    expect(items[1]).toHaveTextContent('60% → 75%');
    expect(items[2]).toHaveTextContent('20/01/2027 → 25/01/2027');
    expect(items[3]).toHaveTextContent('aberto → feito');
    expect(items[0]).toHaveTextContent('(desfeito)');
    expect(items[1]).not.toHaveTextContent('(desfeito)');
  });

  it('só oferece restaurar para etapa e tarefa', async () => {
    const user = userEvent.setup();
    renderItemsPanel(leaderUser);
    server.use(http.get('/api/items/:id/history', () => HttpResponse.json({ history: rows })));
    await user.click(await screen.findByText('Histórico'));
    const list = await screen.findByRole('list', { name: 'Histórico do item' });
    expect(within(list).getAllByRole('button', { name: /Restaurar este valor/ })).toHaveLength(4);
  });

  it('restaurar chama restore e atualiza item e histórico', async () => {
    const user = userEvent.setup();
    const restored: string[] = [];
    let itemGets = 0;
    let historyGets = 0;
    renderItemsPanel(leaderUser);
    server.use(
      http.get('/api/items/:id', () => {
        itemGets += 1;
        return HttpResponse.json(itemDetailFixture);
      }),
      http.get('/api/items/:id/history', () => {
        historyGets += 1;
        return HttpResponse.json({ history: rows });
      }),
      http.post('/api/events/:id/restore', ({ params }) => {
        restored.push(String(params.id));
        return HttpResponse.json({ events: [{ id: 40, field: 'percent', before: 75, after: 60 }] });
      }),
    );
    await user.click(await screen.findByText('Histórico'));
    await screen.findByRole('list', { name: 'Histórico do item' });
    const itemBefore = itemGets;
    const historyBefore = historyGets;
    await user.click(screen.getAllByRole('button', { name: /Restaurar este valor: Montagem em campo · %/ })[1]!);
    await waitFor(() => expect(restored).toEqual(['29']));
    await waitFor(() => expect(itemGets).toBeGreaterThan(itemBefore));
    await waitFor(() => expect(historyGets).toBeGreaterThan(historyBefore));
  });

  it('erro da API ao restaurar aparece em aviso', async () => {
    const user = userEvent.setup();
    renderItemsPanel(leaderUser);
    server.use(
      http.get('/api/items/:id/history', () => HttpResponse.json({ history: rows })),
      http.post('/api/events/:id/restore', () =>
        HttpResponse.json({ error: { code: 'conflict', message: 'Outra pessoa mudou este campo.' } }, { status: 409 }),
      ),
    );
    await user.click(await screen.findByText('Histórico'));
    await screen.findByRole('list', { name: 'Histórico do item' });
    await user.click(screen.getAllByRole('button', { name: /Restaurar este valor/ })[0]!);
    expect(await screen.findByText('Outra pessoa mudou este campo.')).toBeInTheDocument();
  });
});
