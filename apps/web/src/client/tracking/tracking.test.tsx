import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ctItem, itemDetailFixture, overviewFixture } from '../../../test/fixtures';
import { http, HttpResponse, server } from '../../../test/msw';
import { projectListItem, renderClient, type ClientProjectListItem } from '../../../test/client';
import { renderWithProviders } from '../../../test/render';
import { hasWebGL2 } from '../../lib/webgl';
import { reloadPage } from '../../lib/reload';
import { ChunkLoadError } from './chunk-error';
import { useTrackingUrl } from './use-tracking-url';

vi.mock('../../lib/webgl', () => ({ hasWebGL2: vi.fn(() => true) }));

// Falhas simuladas do holograma: pedaço do HUD ou canvas 3D que lança ao renderizar, ou cujo
// download falha (o `lazy` relança a rejeição do import ao renderizar).
const crash = vi.hoisted(() => ({ view: false, canvas: false, chunk: null as 'view' | 'canvas' | null }));
vi.mock('../../lib/reload', () => ({ reloadPage: vi.fn() }));

// Testes de DOM não carregam Three.js: o canvas é um dublê.
vi.mock('../hologram/HoloCanvas', () => {
  function HoloCanvasDouble() {
    if (crash.canvas) throw new Error('falha no 3D');
    if (crash.chunk === 'canvas') throw new ChunkLoadError(new TypeError('Failed to fetch dynamically imported module'));
    return <div data-testid="holo-canvas" />;
  }
  return { default: HoloCanvasDouble, HoloCanvas: HoloCanvasDouble };
});

vi.mock('../hologram/HologramView', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hologram/HologramView')>();
  function HologramViewMaybeCrash(props: Parameters<typeof actual.HologramView>[0]) {
    if (crash.view) throw new Error('falha ao carregar o holograma');
    if (crash.chunk === 'view') throw new ChunkLoadError(new TypeError('Failed to fetch dynamically imported module'));
    return <actual.HologramView {...props} />;
  }
  return { ...actual, default: HologramViewMaybeCrash };
});

const NO_WEBGL = 'Seu navegador não conseguiu abrir o holograma. Mostrando os dados.';
const NO_MODEL = 'O modelo 3D desta usina ainda não está disponível.';

const modeSwitch = () => screen.findByRole('group', { name: 'Modo de visualização' });
const holoButton = async () => within(await modeSwitch()).getByRole('button', { name: 'Holograma' });
const dataButton = async () => within(await modeSwitch()).getByRole('button', { name: 'Dados' });
const holoRegion = () => screen.queryByRole('region', { name: 'Holograma', hidden: true });

function mockMobile(mobile: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && query === '(max-width: 760px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('Acompanhamento: modo inicial', () => {
  beforeEach(() => vi.mocked(hasWebGL2).mockReturnValue(true));
  afterEach(() => vi.unstubAllGlobals());

  it('desktop sem parâmetro abre no Holograma; ?modo=dados abre no Dados', async () => {
    const holo = renderClient('/p/0427');
    expect(await holoButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'false');
    expect(holoRegion()).toBeVisible();
    expect(screen.queryByRole('heading', { name: overviewFixture.project.name })).not.toBeInTheDocument();
    holo.unmount();

    renderClient('/p/0427?modo=dados');
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await holoButton()).toHaveAttribute('aria-pressed', 'false');
    expect(await screen.findByRole('heading', { name: overviewFixture.project.name })).toBeInTheDocument();
    // O holograma só monta na primeira vez que é mostrado.
    expect(holoRegion()).not.toBeInTheDocument();
    // Cabeçalho do modo Dados.
    expect(screen.getByText('Cidade Exemplo/SP · Projeto 0427')).toBeInTheDocument();
    expect(screen.getByText(/^Situação em \d{2}\/\d{2}\/\d{4} · última atualização /)).toBeInTheDocument();
    const planilha = screen.getByRole('link', { name: 'Planilha' });
    expect(planilha).toHaveAttribute('href', `/api/projects/${overviewFixture.project.id}/export.xlsx`);
    expect(planilha).toHaveAttribute('download');
    expect(screen.getByRole('group', { name: 'Progresso geral' })).toHaveTextContent('74%');
  });

  it('celular sem parâmetro abre no Dados', async () => {
    mockMobile(true);
    renderClient('/p/0427');
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('heading', { name: overviewFixture.project.name })).toBeInTheDocument();
    expect(holoRegion()).not.toBeInTheDocument();
    // A chave continua funcionando: o Holograma fica explícito na URL.
    await userEvent.click(await holoButton());
    await waitFor(() => expect(holoRegion()).toBeVisible());
    expect(await holoButton()).toHaveAttribute('aria-pressed', 'true');
  });

  it('sem WebGL abre no Dados com o aviso e a opção Holograma desabilitada', async () => {
    vi.mocked(hasWebGL2).mockReturnValue(false);
    renderClient('/p/0427');
    expect(await screen.findByText(NO_WEBGL)).toBeInTheDocument();
    const holo = await holoButton();
    expect(holo).toBeDisabled();
    expect(holo).toHaveAttribute('title', NO_WEBGL);
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    expect(holoRegion()).not.toBeInTheDocument();
    await userEvent.keyboard('d');
    expect(holoRegion()).not.toBeInTheDocument();
  });

  it('showDemoModel=false abre no Dados com "O modelo 3D desta usina ainda não está disponível."', async () => {
    renderClient('/p/0427', {
      overview: { ...overviewFixture, project: { ...overviewFixture.project, showDemoModel: false } },
    });
    expect(await screen.findByText(NO_MODEL)).toBeInTheDocument();
    const holo = await holoButton();
    expect(holo).toBeDisabled();
    expect(holo).toHaveAttribute('title', NO_MODEL);
    expect(holoRegion()).not.toBeInTheDocument();
  });
});

describe('Acompanhamento: troca de modo', () => {
  beforeEach(() => vi.mocked(hasWebGL2).mockReturnValue(true));

  it('tecla D alterna o modo, mas não quando o foco está num campo de texto', async () => {
    const other: ClientProjectListItem = { ...projectListItem, id: 'proj-0533', code: '0533', name: 'UTM Outra' };
    const { router } = renderClient('/p/0427', { projects: [projectListItem, other] });
    expect(await holoButton()).toHaveAttribute('aria-pressed', 'true');
    const region = holoRegion();

    await userEvent.keyboard('d');
    await waitFor(() => expect(router.state.location.search).toBe('?modo=dados'));
    // Troca de modo entra no histórico: "voltar" desfaz.
    expect(router.state.historyAction).toBe('PUSH');
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    // O holograma fica montado, escondido e inativo.
    await waitFor(() => expect(holoRegion()).not.toBeVisible());
    expect(holoRegion()).toHaveAttribute('data-active', 'false');

    await userEvent.keyboard('D');
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() => expect(holoRegion()).toBeVisible());
    expect(holoRegion()).toBe(region);
    expect(holoRegion()).toHaveAttribute('data-active', 'true');

    // Foco num campo de texto: a tecla é do campo.
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await userEvent.keyboard('d');
    expect(router.state.location.search).toBe('');
    input.remove();

    // Foco num select (o seletor de projeto): também não alterna.
    screen.getByRole('combobox', { name: 'Projeto' }).focus();
    await userEvent.keyboard('d');
    expect(router.state.location.pathname).toBe('/p/0427');
    expect(router.state.location.search).toBe('');

    // Clique na chave também alterna.
    await userEvent.click(await dataButton());
    await waitFor(() => expect(router.state.location.search).toBe('?modo=dados'));
  });

  it('tecla D não alterna com um diálogo ou uma gaveta aberta', async () => {
    const xx = { ...ctItem, id: 'item-xx-99', tag: 'XX-99', name: 'Peça fora do modelo' };
    server.use(http.get('/api/items/:id', () => HttpResponse.json({ ...itemDetailFixture, item: xx })));
    const { router } = renderClient('/p/0427?modo=dados', { overview: { ...overviewFixture, items: [ctItem, xx] } });
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');

    // "Ver todas" as atualizações: diálogo com o foco dentro.
    await userEvent.click(await screen.findByRole('button', { name: 'Ver todas' }));
    const dialog = await screen.findByRole('dialog', { name: /atualizações/i });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await userEvent.keyboard('d');
    expect(router.state.location.search).toBe('?modo=dados');
    expect(dialog).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Gaveta do detalhe (item sem peça no 3D): nem com o foco dentro, nem com o foco fora dela.
    await userEvent.click(within(await screen.findByRole('row', { name: /XX-99/ })).getAllByRole('cell')[1]!);
    const drawer = await screen.findByRole('dialog', { name: 'Detalhe do item' });
    await within(drawer).findByRole('heading', { name: 'Peça fora do modelo' });
    await userEvent.keyboard('d');
    expect(router.state.location.search).toBe('?modo=dados&item=XX-99');
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard('d');
    expect(router.state.location.search).toBe('?modo=dados&item=XX-99');
    expect(screen.getByRole('dialog', { name: 'Detalhe do item' })).toBeInTheDocument();
  });
});

function Harness() {
  const t = useTrackingUrl();
  return (
    <div>
      <output data-testid="state">{JSON.stringify([t.mode, t.itemTag, t.zoneCode, t.paint])}</output>
      <button type="button" onClick={() => t.selectItem('CT-01')}>item</button>
      <button type="button" onClick={() => t.selectZone('Z3')}>zona</button>
      <button type="button" onClick={() => t.selectItem(null)}>sem item</button>
      <button type="button" onClick={() => t.selectItem('CT-02', { mode: 'dados' })}>item nos dados</button>
      <button type="button" onClick={() => t.setPaint('status')}>status</button>
      <button type="button" onClick={() => t.setPaint('holo')}>holo</button>
      <button type="button" onClick={() => t.setPaint('projeto')}>projeto</button>
    </div>
  );
}

describe('useTrackingUrl', () => {
  it('selecionar item tira a zona da URL e vice-versa', async () => {
    const { router } = renderWithProviders(<Harness />, { route: '/p/0427?zona=Z1&pintar=zona' });
    const state = () => JSON.parse(screen.getByTestId('state').textContent!);
    expect(state()).toEqual(['holo', null, 'Z1', 'zona']);

    await userEvent.click(screen.getByRole('button', { name: 'item' }));
    expect(state()).toEqual(['holo', 'CT-01', null, 'zona']);
    expect(router.state.location.search).toBe('?pintar=zona&item=CT-01');
    // Seleção não entra no histórico.
    expect(router.state.historyAction).toBe('REPLACE');

    await userEvent.click(screen.getByRole('button', { name: 'zona' }));
    expect(state()).toEqual(['holo', null, 'Z3', 'zona']);
    expect(router.state.location.search).toBe('?pintar=zona&zona=Z3');
    expect(router.state.historyAction).toBe('REPLACE');

    await userEvent.click(screen.getByRole('button', { name: 'item' }));
    await userEvent.click(screen.getByRole('button', { name: 'sem item' }));
    expect(state()).toEqual(['holo', null, null, 'zona']);

    await userEvent.click(screen.getByRole('button', { name: 'status' }));
    expect(state()).toEqual(['holo', null, null, 'status']);
    await userEvent.click(screen.getByRole('button', { name: 'holo' }));
    expect(router.state.location.search).toBe('?pintar=holo');
    // Cores do projeto são o padrão: sem `pintar` na URL.
    await userEvent.click(screen.getByRole('button', { name: 'projeto' }));
    expect(router.state.location.search).toBe('');

    // Selecionar e trocar de modo juntos: a troca de modo entra no histórico.
    await userEvent.click(screen.getByRole('button', { name: 'item nos dados' }));
    expect(state()).toEqual(['dados', 'CT-02', null, 'projeto']);
    expect(router.state.historyAction).toBe('PUSH');
  });
});

describe('Acompanhamento: falha no holograma', () => {
  beforeEach(() => vi.mocked(hasWebGL2).mockReturnValue(true));
  afterEach(() => {
    crash.view = false;
    crash.canvas = false;
    crash.chunk = null;
    vi.restoreAllMocks();
  });

  it.each([
    ['o HUD do holograma', 'view'],
    ['o canvas 3D', 'canvas'],
  ] as const)('%s lança ao renderizar: abre o modo Dados com o aviso, sem tela em branco', async (_, where) => {
    // O React relata no console o erro que a fronteira pegou.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    crash[where] = true;
    renderClient('/p/0427');
    expect(await screen.findByText(NO_WEBGL)).toBeInTheDocument();
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await holoButton()).toBeDisabled();
    expect(holoRegion()).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: overviewFixture.project.name })).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalled();
  });

  it.each([
    ['do HUD do holograma', 'view'],
    ['do canvas 3D', 'canvas'],
  ] as const)('download %s falha: aviso próprio com "Tentar de novo", não o de WebGL', async (_, where) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    crash.chunk = where;
    renderClient('/p/0427');
    expect(await screen.findByText('Não foi possível carregar o holograma.')).toBeInTheDocument();
    expect(screen.queryByText(NO_WEBGL)).not.toBeInTheDocument();
    expect(await dataButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('heading', { name: overviewFixture.project.name })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();
  });
});
