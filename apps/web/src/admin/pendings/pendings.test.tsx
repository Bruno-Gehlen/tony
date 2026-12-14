import { describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OverviewResponse } from '@tony/shared';
import { http, HttpResponse, server } from '../../../test/msw';
import { renderProjectTab } from '../../../test/panel';
import { leaderUser, overviewFixture } from '../../../test/fixtures';

const pendings: OverviewResponse['pendings'] = [
  { id: 'pd-done', title: 'Licença ambiental', owner: 'Órgão ambiental', dueDate: '2026-12-01', status: 'done', note: '', dueSoon: false, overdue: false },
  { id: 'pd-late', title: 'Terraplenagem', owner: 'Cliente', dueDate: '2026-12-05', status: 'open', note: '', dueSoon: false, overdue: true },
  { id: 'pd-soon', title: 'Energia', owner: 'Concessionária', dueDate: '2026-12-20', status: 'open', note: '', dueSoon: true, overdue: false },
];

function setup() {
  const calls: { method: string; url: string; body: Record<string, unknown> | null }[] = [];
  server.use(
    http.patch('/api/pendings/:id', async ({ request, params }) => {
      calls.push({ method: 'PATCH', url: String(params.id), body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json({ pending: {} });
    }),
    http.post('/api/projects/:id/pendings', async ({ request }) => {
      calls.push({ method: 'POST', url: 'create', body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json({ pending: {} }, { status: 201 });
    }),
    http.delete('/api/pendings/:id', ({ params }) => {
      calls.push({ method: 'DELETE', url: String(params.id), body: null });
      return HttpResponse.json({ ok: true });
    }),
  );
  return calls;
}

describe('Aba Pendências do cliente', () => {
  it('pendência vencida aparece marcada e abertas vêm antes das concluídas', async () => {
    setup();
    renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    await screen.findByDisplayValue('Terraplenagem');
    const titles = screen.getAllByLabelText('Título').map((el) => (el as HTMLInputElement).value);
    expect(titles).toEqual(['Terraplenagem', 'Energia', 'Licença ambiental']);
    const late = screen.getByDisplayValue('Terraplenagem').closest('tr')!;
    expect(within(late).getByText('vencida')).toBeInTheDocument();
    expect(late).toHaveTextContent('▲ vencida');
    const soon = screen.getByDisplayValue('Energia').closest('tr')!;
    expect(within(soon).getByText('vence em breve')).toBeInTheDocument();
    expect(within(soon).getByText('Aberta')).toBeInTheDocument();
    expect(within(screen.getByDisplayValue('Licença ambiental').closest('tr')!).getByText('Concluída')).toBeInTheDocument();
  });

  it('marcar pendência concluída envia status done', async () => {
    const calls = setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    const row = (await screen.findByDisplayValue('Energia')).closest('tr')!;
    await user.click(within(row).getByRole('checkbox', { name: 'Concluída' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'PATCH', url: 'pd-soon', body: { status: 'done' } }));
  });

  it('líder cria pendência', async () => {
    const calls = setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    await user.click(await screen.findByRole('button', { name: 'Nova pendência' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Título'), 'Acesso à obra');
    await user.type(dialog.getByLabelText('Responsável'), 'Cliente');
    await user.type(dialog.getByLabelText('Prazo'), '2026-12-30');
    await user.click(dialog.getByRole('button', { name: 'Criar pendência' }));
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'POST', url: 'create', body: { title: 'Acesso à obra', owner: 'Cliente', dueDate: '2026-12-30' } }),
    );
  });

  it('exclui depois de confirmar', async () => {
    const calls = setup();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    const row = (await screen.findByDisplayValue('Energia')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'Excluir' }));
    await user.click(screen.getByRole('button', { name: 'Excluir pendência' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', url: 'pd-soon', body: null }));
  });

  it('eco do tempo real com observação pendente não apaga o que foi digitado', async () => {
    setup();
    const user = userEvent.setup();
    const { queryClient } = renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    const row = (await screen.findByDisplayValue('Energia')).closest('tr')!;
    const field = within(row).getByLabelText('Observação');
    await user.clear(field);
    await user.type(field, 'digitando');
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['project'] });
      // deixa o efeito que adota o valor do servidor rodar (bem antes dos 800 ms do autosave)
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(within(row).getByLabelText('Observação')).toHaveValue('digitando');
  });

  it('falha ao salvar mantém o valor, mostra o aviso e tentar de novo reenvia o mesmo PATCH', async () => {
    setup();
    const bodies: unknown[] = [];
    let fail = true;
    server.use(
      http.patch('/api/pendings/:id', async ({ request }) => {
        const body = (await request.json()) as { note?: string };
        if (body.note !== 'ok') return HttpResponse.json({});
        bodies.push(body);
        if (fail) return HttpResponse.json({ error: { code: 'x', message: 'Sem conexão.' } }, { status: 500 });
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderProjectTab(leaderUser, 'pendencias', { ...overviewFixture, pendings });
    const row = (await screen.findByDisplayValue('Energia')).closest('tr')!;
    const field = within(row).getByLabelText('Observação');
    await user.clear(field);
    await user.type(field, 'ok');
    const retry = await within(row).findByRole('button', { name: 'Não salvo · Tentar de novo' }, { timeout: 3000 });
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['project'] });
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(within(row).getByLabelText('Observação')).toHaveValue('ok');
    fail = false;
    await user.click(retry);
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0]).toEqual({ note: 'ok' });
  });
});
