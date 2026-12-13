import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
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
});
