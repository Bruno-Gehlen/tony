import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OrgOut, UserOut } from '@tony/shared';
import { renderWithProviders } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { adminUser } from '../../../test/fixtures';
import { AppRoutes } from '../../router';

const FAB = '11111111-1111-4111-8111-111111111111';
const CLI = '22222222-2222-4222-8222-222222222222';
const orgs: OrgOut[] = [
  { id: FAB, name: 'Fábrica UTM', kind: 'factory', cnpj: null },
  { id: CLI, name: 'Prefeitura Exemplo', kind: 'client', cnpj: '12.345.678/0001-90' },
];
const users: UserOut[] = [
  { id: 'u1', orgId: FAB, name: 'Ana Admin', email: 'ana@utm.test', role: 'admin', jobTitle: 'Gerente', active: true, hasPassword: true },
  { id: 'u2', orgId: CLI, name: 'Caio Cliente', email: 'caio@pref.test', role: 'client', jobTitle: null, active: true, hasPassword: false },
  { id: 'u3', orgId: CLI, name: 'Dora Desativada', email: 'dora@pref.test', role: 'client', jobTitle: null, active: false, hasPassword: true },
];

function handlers() {
  server.use(
    http.get('/api/orgs', () => HttpResponse.json({ orgs })),
    http.get('/api/users', () => HttpResponse.json({ users })),
  );
}

function renderUsers() {
  handlers();
  return renderWithProviders(<AppRoutes />, { route: '/admin/usuarios', user: adminUser });
}

describe('Usuários', () => {
  it('situação mostra Convite pendente quando hasPassword é false', async () => {
    renderUsers();
    const row = (await screen.findByText('Caio Cliente')).closest('tr')!;
    expect(within(row).getByText('Convite pendente')).toBeInTheDocument();
    expect(within((await screen.findByText('Ana Admin')).closest('tr')!).getByText('Ativo')).toBeInTheDocument();
    expect(within((await screen.findByText('Dora Desativada')).closest('tr')!).getByText('Desativado')).toBeInTheDocument();
  });

  it('organização cliente só permite o papel Cliente; fábrica só Administrador e Líder', async () => {
    const user = userEvent.setup();
    renderUsers();
    await user.click(await screen.findByRole('button', { name: 'Novo usuário' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Organização'), CLI);
    const role = within(dialog).getByLabelText('Papel');
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cliente']);
    await user.selectOptions(within(dialog).getByLabelText('Organização'), FAB);
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual(['Administrador', 'Líder de montagem']);
  });

  it('reenviar convite chama a rota e mostra "Convite reenviado."', async () => {
    const user = userEvent.setup();
    let called = '';
    renderUsers();
    server.use(
      http.post('/api/users/:id/resend-invite', ({ params }) => {
        called = String(params['id']);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Reenviar convite para Caio Cliente' }));
    expect(await screen.findByText('Convite reenviado.')).toBeInTheDocument();
    expect(called).toBe('u2');
    expect(screen.queryByRole('button', { name: 'Reenviar convite para Ana Admin' })).not.toBeInTheDocument();
  });

  it('e-mail repetido mostra o erro da API no campo e-mail', async () => {
    const user = userEvent.setup();
    renderUsers();
    server.use(
      http.post('/api/users', () =>
        HttpResponse.json({ error: { code: 'email_taken', message: 'Já existe um usuário com este e-mail.' } }, { status: 409 }),
      ),
    );
    await user.click(await screen.findByRole('button', { name: 'Novo usuário' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Organização'), CLI);
    await user.type(within(dialog).getByLabelText('Nome'), 'Caio Outro');
    await user.type(within(dialog).getByLabelText('E-mail'), 'caio@pref.test');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    const email = within(dialog).getByLabelText('E-mail');
    await waitFor(() => expect(email).toHaveAccessibleDescription('Já existe um usuário com este e-mail.'));
  });

  it('desativar pede confirmação e envia active false', async () => {
    const user = userEvent.setup();
    let body: unknown;
    renderUsers();
    server.use(
      http.patch('/api/users/:id', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: { ...users[1], active: false } });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Desativar Caio Cliente' }));
    expect(screen.getByText('A pessoa perde o acesso na hora.')).toBeInTheDocument();
    expect(body).toBeUndefined();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desativar' }));
    await waitFor(() => expect(body).toEqual({ active: false }));
  });

  it('filtra por organização e papel', async () => {
    const user = userEvent.setup();
    renderUsers();
    await screen.findByText('Ana Admin');
    await user.selectOptions(screen.getByLabelText('Filtrar por organização'), CLI);
    expect(screen.queryByText('Ana Admin')).not.toBeInTheDocument();
    expect(screen.getByText('Caio Cliente')).toBeInTheDocument();
  });
});

describe('Clientes', () => {
  it('lista clientes com nº de usuários e a fábrica em seção separada', async () => {
    handlers();
    renderWithProviders(<AppRoutes />, { route: '/admin/clientes', user: adminUser });
    const row = (await screen.findByText('Prefeitura Exemplo')).closest('tr')!;
    expect(within(row).getByText('12.345.678/0001-90')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fábrica' })).toBeInTheDocument();
    expect(screen.getByText('Fábrica UTM')).toBeInTheDocument();
  });

  it('cria cliente', async () => {
    const user = userEvent.setup();
    let body: unknown;
    handlers();
    server.use(
      http.post('/api/orgs', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ org: { id: 'x', name: 'Nova', kind: 'client', cnpj: null } }, { status: 201 });
      }),
    );
    renderWithProviders(<AppRoutes />, { route: '/admin/clientes', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    await user.type(screen.getByLabelText('Nome'), 'Nova');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(body).toEqual({ name: 'Nova', kind: 'client', cnpj: null }));
  });
});
