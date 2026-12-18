import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import type { ProjectDetailResponse } from '@tony/shared';
import { renderWithProviders } from '../../../test/render';
import { http, HttpResponse, server } from '../../../test/msw';
import { adminUser, leaderUser } from '../../../test/fixtures';
import { AppRoutes } from '../../router';
import { act } from '@testing-library/react';
import { FakeEventSource } from '../../../test/setup';
import { PROJECT_TABS } from './ProjectLayout';

function Probe() {
  const { pathname } = useLocation();
  return <output data-testid="location">{pathname}</output>;
}
const App = () => (
  <>
    <AppRoutes />
    <Probe />
  </>
);

const project = {
  id: 'proj-0427',
  code: '0427',
  name: 'UTM Cliente Exemplo',
  city: 'Cidade Exemplo',
  state: 'SP',
  contractDate: '2026-06-02',
  contractDelivery: '2027-03-15',
  status: 'assembly' as const,
  showDemoModel: true,
  signerName: null,
  signerRole: null,
  signerRegistry: null,
};
const detail: ProjectDetailResponse = { project, zones: [], leaders: [], accessOrgs: [] };

function projectHandlers() {
  server.use(
    http.get('/api/projects', () => HttpResponse.json({ projects: [project] })),
    http.get('/api/projects/:id', ({ params }) =>
      params['id'] === 'proj-0427'
        ? HttpResponse.json(detail)
        : HttpResponse.json({ error: { code: 'not_found', message: 'Projeto não encontrado.' } }, { status: 404 }),
    ),
  );
}

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  );
}

const NO_ACCESS = 'Você não tem acesso a esta área.';

describe('painel: casca, lista e página do projeto', () => {
  beforeEach(() => mockMatchMedia(false));
  afterEach(() => mockMatchMedia(false));

  it('líder vê só Projetos no menu e as abas Itens, Marcos, Fotos, Documentos', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: leaderUser });
    const tabs = await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Itens e progresso',
      'Marcos',
      'Fotos',
      'Documentos',
    ]);
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getAllByRole('link').map((a) => a.textContent)).toEqual(['Projetos']);
    expect(screen.getByText('Líder de montagem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar dados' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Excluir projeto' })).not.toBeInTheDocument();
  });

  it('admin vê as 6 abas na ordem de PROJECT_TABS, sem Modelo 3D e sem os menus de modelos', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: adminUser });
    const tabs = await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual(PROJECT_TABS.map((t) => t.label));
    expect(PROJECT_TABS.map((t) => t.slug)).toEqual([
      'itens',
      'planejamento',
      'marcos',
      'fotos',
      'documentos',
      'acesso',
    ]);
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Projetos',
      'Clientes',
      'Usuários',
    ]);
    expect(screen.getByRole('heading', { name: /UTM · UTM Cliente Exemplo · Projeto 0427/ })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Ver tela do cliente/ });
    expect(link).toHaveAttribute('href', '/p/0427');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('mostra "Reconectando…" só depois de um erro do stream e some ao reconectar', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: adminUser });
    await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(FakeEventSource.last.url).toBe('/api/projects/proj-0427/stream');
    expect(screen.queryByText('Reconectando…')).not.toBeInTheDocument();
    act(() => FakeEventSource.last.emitError());
    expect(screen.getByText('Reconectando…')).toBeInTheDocument();
    act(() => FakeEventSource.last.emit('ready'));
    expect(screen.queryByText('Reconectando…')).not.toBeInTheDocument();
  });

  it('líder em /admin/projetos/:id/planejamento vê "Você não tem acesso a esta área."', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/planejamento', user: leaderUser });
    expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();
  });

  it('aba inexistente na URL mostra "Você não tem acesso a esta área."', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/xyz', user: adminUser });
    expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();
  });

  it('líder em /admin/usuarios vê "Você não tem acesso a esta área."', async () => {
    renderWithProviders(<App />, { route: '/admin/usuarios', user: leaderUser });
    expect(await screen.findByText(NO_ACCESS)).toBeInTheDocument();
  });

  it('projeto 404 mostra "Projeto não encontrado."', async () => {
    projectHandlers();
    renderWithProviders(<App />, { route: '/admin/projetos/outro/itens', user: leaderUser });
    expect(await screen.findByText('Projeto não encontrado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voltar para os projetos/ })).toHaveAttribute('href', '/admin/projetos');
  });

  it('lista de projetos e listas vazias por papel', async () => {
    projectHandlers();
    const first = renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    const row = await screen.findByRole('link', { name: /UTM Cliente Exemplo/ });
    expect(row).toHaveAttribute('href', '/admin/projetos/proj-0427/itens');
    expect(screen.getByText('Cidade Exemplo/SP')).toBeInTheDocument();
    expect(screen.getByText('Montagem')).toBeInTheDocument();
    first.unmount();

    server.use(http.get('/api/projects', () => HttpResponse.json({ projects: [] })));
    const second = renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    expect(await screen.findByText('Nenhum projeto ainda.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Novo projeto' }).length).toBeGreaterThan(0);
    second.unmount();

    renderWithProviders(<App />, { route: '/admin/projetos', user: leaderUser });
    expect(await screen.findByText('Você ainda não foi designado para nenhum projeto.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo projeto' })).not.toBeInTheDocument();
  });

  async function fillNewProject(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Novo projeto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo projeto' });
    await user.type(within(dialog).getByLabelText('Código'), '0999');
    await user.type(within(dialog).getByLabelText('Nome'), 'UTM Nova');
    await user.type(within(dialog).getByLabelText('Cidade'), 'Campinas');
    await user.type(within(dialog).getByLabelText('UF'), 'SP');
    await user.type(within(dialog).getByLabelText('Data do contrato'), '2026-12-01');
    await user.type(within(dialog).getByLabelText('Entrega contratual'), '2027-12-01');
    return dialog;
  }

  it('criar projeto com código repetido mostra o erro no campo código', async () => {
    server.use(
      http.get('/api/projects', () => HttpResponse.json({ projects: [] })),
      http.post('/api/projects', () =>
        HttpResponse.json(
          { error: { code: 'code_taken', message: 'Já existe um projeto com este código.' } },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    const dialog = await fillNewProject(user);
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));
    const code = within(dialog).getByLabelText('Código');
    await waitFor(() => expect(code).toHaveAccessibleDescription('Já existe um projeto com este código.'));
    expect(code).toHaveAttribute('aria-invalid', 'true');
  });

  it('criar projeto leva à aba itens do novo projeto', async () => {
    let sent: unknown;
    server.use(
      http.get('/api/projects', () => HttpResponse.json({ projects: [] })),
      http.post('/api/projects', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ project: { ...project, id: 'proj-new', code: '0999' } }, { status: 201 });
      }),
      http.get('/api/projects/proj-new', () =>
        HttpResponse.json({ ...detail, project: { ...project, id: 'proj-new', code: '0999', name: 'UTM Nova' } }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    const dialog = await fillNewProject(user);
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos/proj-new/itens'));
    expect(sent).toMatchObject({ code: '0999', name: 'UTM Nova', city: 'Campinas', state: 'SP' });
    expect(await screen.findByRole('heading', { name: /Projeto 0999/ })).toBeInTheDocument();
  });

  it('admin edita dados do projeto, incluindo o modelo ilustrativo', async () => {
    let sent: Record<string, unknown> | undefined;
    server.use(
      http.get('/api/projects', () => HttpResponse.json({ projects: [project] })),
      http.get('/api/projects/proj-0427', () => HttpResponse.json(detail)),
      http.patch('/api/projects/proj-0427', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ project: { ...project, name: 'Novo nome', showDemoModel: false } });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Editar dados' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar dados' });
    const name = within(dialog).getAllByLabelText('Nome')[0]!;
    await user.clear(name);
    await user.type(name, 'Novo nome');
    await user.click(within(dialog).getByLabelText('Mostrar modelo ilustrativo'));
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toMatchObject({ name: 'Novo nome', showDemoModel: false });
  });

  it('admin exclui o projeto só depois de digitar o código e volta para a lista', async () => {
    let deleted = false;
    server.use(
      http.get('/api/projects', () => HttpResponse.json({ projects: deleted ? [] : [project] })),
      http.get('/api/projects/proj-0427', () => HttpResponse.json(detail)),
      http.delete('/api/projects/proj-0427', () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Excluir projeto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir projeto' });
    const confirm = within(dialog).getByRole('button', { name: 'Excluir projeto' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/digite o código do projeto/), '04');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/digite o código do projeto/), '27');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
    expect(screen.getByTestId('location').textContent).toBe('/admin/projetos');
    expect(deleted).toBe(true);
    expect(await screen.findByText('Projeto 0427 excluído.')).toBeInTheDocument();
  });

  it('editar dados envia o responsável técnico; criar projeto não mostra os campos', async () => {
    let sent: Record<string, unknown> | undefined;
    server.use(
      http.get('/api/projects', () => HttpResponse.json({ projects: [project] })),
      http.get('/api/projects/proj-0427', () => HttpResponse.json(detail)),
      http.patch('/api/projects/proj-0427', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ project });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos/proj-0427/itens', user: adminUser });
    await user.click(await screen.findByRole('button', { name: 'Editar dados' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar dados' });
    const group = within(dialog).getByRole('group', { name: 'Responsável técnico (assina o relatório PDF)' });
    expect(within(group).getByLabelText('Registro profissional')).toHaveAttribute('placeholder', 'CREA 000000/UF');
    await user.type(within(group).getByLabelText('Nome'), 'Ana Souza');
    await user.type(within(group).getByLabelText('Cargo'), 'Engenheira responsável');
    await user.type(within(group).getByLabelText('Registro profissional'), 'CREA 123456/SP');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toMatchObject({
      signerName: 'Ana Souza',
      signerRole: 'Engenheira responsável',
      signerRegistry: 'CREA 123456/SP',
    });
  });

  it('criar projeto não mostra o grupo do responsável técnico', async () => {
    server.use(http.get('/api/projects', () => HttpResponse.json({ projects: [] })));
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    const dialog = await fillNewProject(user);
    expect(within(dialog).queryByText(/Responsável técnico/)).not.toBeInTheDocument();
  });

  it('no celular a barra lateral vira menu', async () => {
    mockMatchMedia(true);
    projectHandlers();
    const user = userEvent.setup();
    renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    await screen.findByRole('link', { name: /UTM Cliente Exemplo/ });
    expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(within(menu).getByRole('link', { name: 'Usuários' })).toBeInTheDocument();
  });
});
