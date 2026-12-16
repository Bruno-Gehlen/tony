import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OverviewResponse } from '@tony/shared';
import { http, HttpResponse, server } from '../../test/msw';
import { adminUser, clientUser, leaderUser, overviewFixture } from '../../test/fixtures';
import { projectListItem, renderClient, type ClientProjectListItem } from '../../test/client';
import { FakeEventSource } from '../../test/setup';
import { qk } from '../lib/query-keys';
import { ModeSlotContext, ModeSwitchSlot } from './mode-slot';

const other: ClientProjectListItem = {
  id: 'proj-0533',
  code: '0533',
  name: 'UTM Outra Cidade',
  city: 'Outra Cidade',
  state: 'MG',
  status: 'manufacturing',
};

const overviewFor = (id: string): OverviewResponse =>
  id === other.id
    ? { ...overviewFixture, project: { ...overviewFixture.project, id: other.id, code: other.code, name: other.name } }
    : overviewFixture;

const topBar = () => screen.getByRole('banner');

describe('seletor de projeto (/p)', () => {
  it('cliente com um projeto vai direto para /p/0427', async () => {
    const { router } = renderClient('/p');
    await waitFor(() => expect(router.state.location.pathname).toBe('/p/0427'));
    expect(await screen.findByRole('navigation', { name: 'Abas do projeto' })).toBeInTheDocument();
    // `replace`: voltar não cai de novo em /p.
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('cliente com dois projetos vê a lista e escolhe um', async () => {
    const { router } = renderClient('/p', { projects: [projectListItem, other], overview: overviewFor });
    const cards = await screen.findAllByRole('link', { name: /UTM/ });
    expect(cards).toHaveLength(2);
    expect(cards[1]).toHaveTextContent('0533');
    expect(cards[1]).toHaveTextContent('UTM Outra Cidade');
    expect(cards[1]).toHaveTextContent('Outra Cidade/MG');
    expect(cards[1]).toHaveTextContent('Fabricação');
    await userEvent.click(cards[1]!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/p/0533'));
    expect(await screen.findByRole('navigation', { name: 'Abas do projeto' })).toBeInTheDocument();
  });

  it('cliente sem projetos vê "Nenhum projeto disponível para o seu acesso."', async () => {
    server.use(http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })));
    const { router } = renderClient('/p', { projects: [] });
    expect(await screen.findByText('Nenhum projeto disponível para o seu acesso.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
  });
});

describe('estrutura do cliente (/p/:codigo)', () => {
  it('código desconhecido mostra "Projeto não encontrado." e o link para /p', async () => {
    renderClient('/p/9999');
    expect(await screen.findByText('Projeto não encontrado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar aos meus projetos' })).toHaveAttribute('href', '/p');
    // Nenhum dado de projeto foi pedido para um código fora da lista.
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it.each([403, 404])('overview %i (acesso retirado depois da lista) mostra "Projeto não encontrado."', async (status) => {
    renderClient('/p/0427');
    server.use(
      http.get('/api/projects/:id/overview', () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'Projeto não encontrado' } }, { status }),
      ),
    );
    expect(await screen.findByText('Projeto não encontrado.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar aos meus projetos' })).toHaveAttribute('href', '/p');
    expect(screen.queryByRole('heading', { name: overviewFixture.project.name })).not.toBeInTheDocument();
  });

  it('barra superior: marca, abas, espaço da chave e Sair', async () => {
    renderClient('/p/0427');
    const tabs = await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(within(tabs).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Acompanhamento', '/p/0427'],
      ['Fotos', '/p/0427/fotos'],
      ['Documentos', '/p/0427/documentos'],
    ]);
    expect(within(tabs).getByRole('link', { name: 'Acompanhamento' })).toHaveAttribute('aria-current', 'page');
    expect(within(topBar()).getByRole('img', { name: 'Vireo' })).toBeInTheDocument();
    expect(document.getElementById('client-mode-slot')).toBeInTheDocument();
    expect(within(topBar()).getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    // O stream do projeto fica aberto enquanto a tela está montada.
    expect(FakeEventSource.last.url).toBe(`/api/projects/${overviewFixture.project.id}/stream`);
  });

  it('a aba Acompanhamento volta com o modo, a seleção e a pintura de antes de Fotos', async () => {
    const { router } = renderClient('/p/0427?modo=dados&item=CT-01');
    const tabs = await screen.findByRole('navigation', { name: 'Abas do projeto' });
    await userEvent.click(within(tabs).getByRole('link', { name: 'Fotos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/p/0427/fotos'));
    const back = within(tabs).getByRole('link', { name: 'Acompanhamento' });
    expect(back).toHaveAttribute('href', '/p/0427?modo=dados&item=CT-01');
    expect(back).not.toHaveAttribute('aria-current');
  });

  it('mostra "Reconectando…" só depois de um erro do stream', async () => {
    renderClient('/p/0427');
    await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(screen.queryByText('Reconectando…')).not.toBeInTheDocument();
    act(() => FakeEventSource.last.emitError());
    expect(screen.getByText('Reconectando…')).toBeInTheDocument();
    act(() => FakeEventSource.last.emit('ready'));
    expect(screen.queryByText('Reconectando…')).not.toBeInTheDocument();
  });

  it('seletor de projeto aparece só com 2 ou mais e mantém a aba ao trocar', async () => {
    const single = renderClient('/p/0427/fotos');
    await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(screen.queryByRole('combobox', { name: 'Projeto' })).not.toBeInTheDocument();
    single.unmount();

    const { router } = renderClient('/p/0427/fotos', { projects: [projectListItem, other], overview: overviewFor });
    const select = await screen.findByRole('combobox', { name: 'Projeto' });
    expect(select).toHaveValue('0427');
    await userEvent.selectOptions(select, '0533');
    await waitFor(() => expect(router.state.location.pathname).toBe('/p/0533/fotos'));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Projeto' })).toHaveValue('0533'));
  });

  it('admin vê o link "Painel"; cliente não', async () => {
    const asClient = renderClient('/p/0427', { user: clientUser });
    await screen.findByRole('navigation', { name: 'Abas do projeto' });
    expect(screen.queryByRole('link', { name: 'Painel' })).not.toBeInTheDocument();
    asClient.unmount();

    renderClient('/p/0427', { user: adminUser });
    expect(await screen.findByRole('link', { name: 'Painel' })).toHaveAttribute(
      'href',
      `/admin/projetos/${overviewFixture.project.id}/itens`,
    );
  });

  it('líder também abre a tela do cliente e vê o link "Painel"', async () => {
    renderClient('/p/0427', { user: leaderUser });
    expect(await screen.findByRole('link', { name: 'Painel' })).toBeInTheDocument();
  });

  it('falha de rede sem dados mostra a mensagem e "Tentar de novo"', async () => {
    renderClient('/p/0427');
    // O overview só é pedido depois da lista de projetos: dá tempo de trocar a resposta.
    server.use(http.get('/api/projects/:id/overview', () => HttpResponse.error()));
    expect(await screen.findByText('Sem conexão. Verifique a internet e tente de novo.')).toBeInTheDocument();
    expect(screen.queryByTestId('client-outlet')).not.toBeInTheDocument();
    server.use(http.get('/api/projects/:id/overview', () => HttpResponse.json(overviewFixture)));
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByTestId('client-outlet')).toBeInTheDocument();
  });

  it('falha de rede com dados já carregados mantém a tela e mostra o aviso', async () => {
    const { queryClient } = renderClient('/p/0427');
    await screen.findByRole('navigation', { name: 'Abas do projeto' });
    await screen.findByTestId('client-outlet');
    server.use(http.get('/api/projects/:id/overview', () => HttpResponse.error()));
    await act(() => queryClient.refetchQueries({ queryKey: qk.overview(overviewFixture.project.id) }));
    expect(await screen.findByText('Sem conexão — dados podem estar desatualizados')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Abas do projeto' })).toBeInTheDocument();
    expect(screen.getByTestId('client-outlet')).toBeInTheDocument();
  });
});

describe('barra superior no celular', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('abas numa linha abaixo da marca; seletor, Painel e Sair no menu ⋯', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    renderClient('/p/0427', { user: adminUser, projects: [projectListItem, other], overview: overviewFor });
    expect(await screen.findByRole('navigation', { name: 'Abas do projeto' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Projeto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'Mais opções' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', { name: 'Projeto' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Painel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    expect(document.getElementById('client-mode-slot')).toBeInTheDocument();
  });
});

describe('ModeSwitchSlot', () => {
  it('leva o conteúdo para o espaço da barra superior; sem espaço, não mostra nada', () => {
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    render(
      <ModeSlotContext.Provider value={slot}>
        <ModeSwitchSlot>
          <button type="button">Dados</button>
        </ModeSwitchSlot>
      </ModeSlotContext.Provider>,
    );
    expect(within(slot).getByRole('button', { name: 'Dados' })).toBeInTheDocument();
    slot.remove();

    render(
      <ModeSwitchSlot>
        <button type="button">Holograma</button>
      </ModeSwitchSlot>,
    );
    expect(screen.queryByRole('button', { name: 'Holograma' })).not.toBeInTheDocument();
  });
});
