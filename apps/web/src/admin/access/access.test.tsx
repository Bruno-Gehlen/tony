import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OrgOut, ProjectDetailResponse, UserOut } from '@tony/shared';
import { renderWithProviders } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { adminUser } from '../../../test/fixtures';
import { AppRoutes } from '../../router';

const FAB = '11111111-1111-4111-8111-111111111111';
const A = '22222222-2222-4222-8222-222222222222';
const B = '33333333-3333-4333-8333-333333333333';
const orgs: OrgOut[] = [
  { id: FAB, name: 'Fábrica UTM', kind: 'factory', cnpj: null },
  { id: A, name: 'Prefeitura A', kind: 'client', cnpj: null },
  { id: B, name: 'Prefeitura B', kind: 'client', cnpj: null },
];
const users: UserOut[] = [
  { id: 'l1', orgId: FAB, name: 'Lia Líder', email: 'lia@utm.test', role: 'leader', jobTitle: null, active: true, hasPassword: true },
  { id: 'l2', orgId: FAB, name: 'Leo Inativo', email: 'leo@utm.test', role: 'leader', jobTitle: null, active: false, hasPassword: true },
  { id: 'c1', orgId: A, name: 'Caio Cliente', email: 'caio@a.test', role: 'client', jobTitle: null, active: true, hasPassword: false },
];
const detail: ProjectDetailResponse = {
  project: { id: 'proj-1', code: '0427', name: 'UTM X', city: 'Cidade', state: 'SP', contractDate: '2026-06-02', contractDelivery: '2027-03-15', status: 'assembly', showDemoModel: false, signerName: null, signerRole: null, signerRegistry: null },
  zones: [],
  leaders: [],
  accessOrgs: [{ id: A, name: 'Prefeitura A' }],
};

function setup() {
  server.use(
    http.get('/api/projects/:id', () => HttpResponse.json(detail)),
    http.get('/api/orgs', () => HttpResponse.json({ orgs })),
    http.get('/api/users', () => HttpResponse.json({ users })),
  );
  return renderWithProviders(<AppRoutes />, { route: '/admin/projetos/proj-1/acesso', user: adminUser });
}

describe('Acesso do cliente', () => {
  it('marcar organização envia PUT access com todas as marcadas', async () => {
    const user = userEvent.setup();
    let body: unknown;
    setup();
    server.use(
      http.put('/api/projects/:id/access', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(await screen.findByRole('checkbox', { name: 'Prefeitura A' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Prefeitura B' }));
    await waitFor(() => expect(body).toEqual({ orgIds: [A, B] }));
  });

  it('desmarcar a última organização pede confirmação', async () => {
    const user = userEvent.setup();
    let body: unknown;
    setup();
    server.use(
      http.put('/api/projects/:id/access', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await user.click(await screen.findByRole('checkbox', { name: 'Prefeitura A' }));
    expect(screen.getByText('Nenhum cliente vai ver este projeto.')).toBeInTheDocument();
    expect(body).toBeUndefined();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover acesso' }));
    await waitFor(() => expect(body).toEqual({ orgIds: [] }));
  });

  it('lista só líderes ativos e salva PUT leaders no ato', async () => {
    const user = userEvent.setup();
    let body: unknown;
    setup();
    server.use(
      http.put('/api/projects/:id/leaders', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await user.click(await screen.findByRole('checkbox', { name: 'Lia Líder' }));
    await waitFor(() => expect(body).toEqual({ userIds: ['l1'] }));
    expect(screen.queryByRole('checkbox', { name: 'Leo Inativo' })).not.toBeInTheDocument();
  });

  it('convidar pessoa na aba Acesso cria usuário client na organização certa', async () => {
    const user = userEvent.setup();
    let body: unknown;
    setup();
    server.use(
      http.post('/api/users', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: users[2] }, { status: 201 });
      }),
    );
    const group = await screen.findByRole('group', { name: 'Pessoas de Prefeitura A' });
    expect(within(group).getByText('Caio Cliente')).toBeInTheDocument();
    expect(within(group).getByText('Convite pendente')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Pessoas de Prefeitura B' })).not.toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: /Convidar pessoa/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Nome'), 'Nina Nova');
    await user.type(within(dialog).getByLabelText('E-mail'), 'nina@a.test');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    await waitFor(() =>
      expect(body).toEqual({ orgId: A, name: 'Nina Nova', email: 'nina@a.test', role: 'client', jobTitle: '' }),
    );
  });
});
