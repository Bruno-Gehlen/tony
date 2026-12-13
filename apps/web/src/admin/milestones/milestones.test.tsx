import { describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../../test/msw';
import { renderProjectTab } from '../../../test/panel';
import { adminUser, leaderUser } from '../../../test/fixtures';

function capture() {
  const calls: { method: string; url: string; body: Record<string, unknown> | null }[] = [];
  server.use(
    http.patch('/api/milestones/:id', async ({ request, params }) => {
      calls.push({ method: 'PATCH', url: String(params.id), body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json({ milestone: {} });
    }),
    http.post('/api/projects/:id/milestones', async ({ request }) => {
      calls.push({ method: 'POST', url: 'create', body: (await request.json()) as Record<string, unknown> });
      return HttpResponse.json({ milestone: {} }, { status: 201 });
    }),
    http.delete('/api/milestones/:id', ({ params }) => {
      calls.push({ method: 'DELETE', url: String(params.id), body: null });
      return HttpResponse.json({ ok: true });
    }),
  );
  return calls;
}

describe('Aba Marcos', () => {
  it('líder vê nome e previsto do marco só para leitura e edita realizado', async () => {
    capture();
    renderProjectTab(leaderUser, 'marcos');
    const row = (await screen.findByText('Montagem concluída')).closest('tr')!;
    expect(within(row).getByText('05/02/2027')).toBeInTheDocument();
    expect(within(row).queryByLabelText('Nome do marco')).toBeNull();
    expect(within(row).queryByLabelText('Data prevista')).toBeNull();
    expect(within(row).getByLabelText('Data realizada')).toBeInTheDocument();
    expect(within(row).getByText('Em risco')).toBeInTheDocument();
    expect(screen.getByText('Concluído')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo marco' })).toBeNull();
  });

  it('mudar a data realizada envia PATCH actualDate no ato', async () => {
    const calls = capture();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'marcos');
    const row = (await screen.findByText('Montagem concluída')).closest('tr')!;
    await user.type(within(row).getByLabelText('Data realizada'), '2027-02-10');
    await waitFor(() => expect(calls).toContainEqual({ method: 'PATCH', url: 'ms-2', body: { actualDate: '2027-02-10' } }));
  });

  it('observação salva depois de 800 ms e só com os campos permitidos ao líder', async () => {
    const calls = capture();
    const user = userEvent.setup();
    renderProjectTab(leaderUser, 'marcos');
    const row = (await screen.findByText('Montagem concluída')).closest('tr')!;
    const note = within(row).getByLabelText('Observação');
    await user.clear(note);
    await user.type(note, 'ok');
    await waitFor(() => expect(calls).toHaveLength(1), { timeout: 3000 });
    expect(calls[0]!.body).toEqual({ note: 'ok' });
  });

  it('admin cria marco com nome e data prevista', async () => {
    const calls = capture();
    const user = userEvent.setup();
    renderProjectTab(adminUser, 'marcos');
    await user.click(await screen.findByRole('button', { name: 'Novo marco' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Nome'), 'Entrega final');
    await user.type(dialog.getByLabelText('Data prevista'), '2027-03-15');
    await user.click(dialog.getByRole('button', { name: 'Criar marco' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'POST', url: 'create', body: { name: 'Entrega final', plannedDate: '2027-03-15' } }));
  });

  it('admin exclui marco depois de confirmar', async () => {
    const calls = capture();
    const user = userEvent.setup();
    renderProjectTab(adminUser, 'marcos');
    const row = (await screen.findByDisplayValue('Montagem concluída')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'Excluir' }));
    expect(calls).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Excluir marco' }));
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', url: 'ms-2', body: null }));
  });

  it('eco do tempo real com observação pendente não apaga o que foi digitado', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderProjectTab(leaderUser, 'marcos');
    const row = (await screen.findByText('Montagem concluída')).closest('tr')!;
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
    const bodies: unknown[] = [];
    let fail = true;
    server.use(
      http.patch('/api/milestones/:id', async ({ request }) => {
        const body = (await request.json()) as { note?: string };
        if (body.note !== 'ok') return HttpResponse.json({});
        bodies.push(body);
        if (fail) return HttpResponse.json({ error: { code: 'x', message: 'Sem conexão.' } }, { status: 500 });
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderProjectTab(leaderUser, 'marcos');
    const row = (await screen.findByText('Montagem concluída')).closest('tr')!;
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
