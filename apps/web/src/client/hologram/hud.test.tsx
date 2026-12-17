import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FeedItem, OverviewItem, OverviewResponse } from '@tony/shared';
import { ctItem, itemDetailFixture, overviewFixture } from '../../../test/fixtures';
import { renderClient } from '../../../test/client';
import { http, HttpResponse, server } from '../../../test/msw';
import { FakeEventSource } from '../../../test/setup';
import type { HoloCanvasProps } from './HoloCanvas';

vi.mock('../../lib/webgl', () => ({ hasWebGL2: () => true }));

// Dublê do canvas: botões que fazem o que o clique, o hover e a perda de contexto fariam.
vi.mock('./HoloCanvas', async () => {
  const { clickTarget, CONTEXT_HIT } = await vi.importActual<typeof import('./scene-model')>('./scene-model');
  function HoloCanvasDouble(p: HoloCanvasProps) {
    return (
      <div
        data-testid="holo-canvas"
        data-paint={p.paint}
        data-selected={p.selected ? `${p.selected.kind}:${p.selected.key}` : ''}
        data-hovered={p.hoveredTag ?? ''}
        data-active={String(p.active)}
        data-mobile={String(p.mobile)}
      >
        {p.scene.nodes.map((n) => (
          <button
            key={n.tag}
            type="button"
            onClick={() => {
              // Como o `Picker`: clique que acerta só contexto não chama `onPick`.
              const t = clickTarget([{ tag: n.tag, distance: 1 }], p.scene.nodes);
              if (t !== CONTEXT_HIT && typeof t !== 'symbol') p.onPick(t);
            }}
          >
            {`pick:${n.tag}`}
          </button>
        ))}
        <button type="button" onClick={() => p.onPick(null)}>
          pick:vazio
        </button>
        {p.scene.nodes.map((n) => (
          <button key={n.tag} type="button" onClick={() => p.onHover(n.tag)}>
            {`hover:${n.tag}`}
          </button>
        ))}
        <button type="button" onClick={() => p.onContextLost()}>
          perder contexto
        </button>
      </div>
    );
  }
  return { default: HoloCanvasDouble, HoloCanvas: HoloCanvasDouble };
});

const NO_WEBGL = 'Seu navegador não conseguiu abrir o holograma. Mostrando os dados.';

const feedEntry = (i: number): FeedItem => ({
  id: `fd-${i}`,
  itemId: ctItem.id,
  itemName: ctItem.name,
  itemTag: ctItem.tag,
  user: { name: 'Líder Demo' },
  startedAt: `2026-12-1${i}T10:00:00.000Z`,
  endedAt: `2026-12-1${i}T11:00:00.000Z`,
  summary: `Resumo ${i}`,
  clientNote: null,
  photos: [],
});

const orphan: OverviewItem = { ...ctItem, id: 'item-xx-99', tag: 'XX-99', name: 'Peça avulsa', position: 1, situation: 'late', percent: 10 };

const overview: OverviewResponse = {
  ...overviewFixture,
  zones: [
    { id: 'zone-z1', code: 'Z1', name: 'Recepção', position: 1, percent: 30, plannedPercent: 40, itemCount: 0 },
    { ...overviewFixture.zones[0]!, itemCount: 2 },
  ],
  items: [ctItem, orphan],
  feed: [feedEntry(1), feedEntry(2), feedEntry(3), feedEntry(4)].reverse(),
};

function withItem(percent: number): OverviewResponse {
  return { ...overview, items: overview.items.map((i) => (i.id === ctItem.id ? { ...i, percent } : i)) };
}

function setup(route = '/p/0427', data: OverviewResponse = overview) {
  server.use(
    http.get('/api/items/:id', ({ params }) =>
      params.id === ctItem.id
        ? HttpResponse.json(itemDetailFixture)
        : HttpResponse.json({ ...itemDetailFixture, item: orphan }),
    ),
  );
  return renderClient(route, { overview: data });
}

const hud = () => screen.findByTestId('holo-canvas');
const search = (router: { state: { location: { search: string } } }) => router.state.location.search;
const summary = () => screen.getByRole('region', { name: 'Resumo do projeto' });
const feedPanel = () => screen.queryByRole('region', { name: 'Últimas atualizações' });
const legend = () => screen.getByRole('region', { name: 'Legenda' });

function mockMobile(mobile: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && query === '(max-width: 760px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe('HUD do holograma', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('mostra o anel com 74% e as zonas; clicar em Catação põe ?zona=Z3 e abre o painel da zona', async () => {
    const { router } = setup();
    await hud();
    const s = summary();
    expect(within(s).getByText('Cidade Exemplo/SP · Projeto 0427')).toBeInTheDocument();
    expect(within(s).getByText('UTM Cliente Exemplo')).toBeInTheDocument();
    expect(within(s).getByRole('img', { name: 'Progresso geral 74%' })).toBeInTheDocument();
    expect(within(s).getByText('Montagem')).toBeInTheDocument();
    expect(within(s).getByText('Entrega 19/03/2027 · faltam 96 dias · +4 d vs. contrato')).toBeInTheDocument();
    const zones = within(s).getAllByRole('button', { name: /^Z\d/ });
    expect(zones.map((z) => z.textContent)).toEqual(['Z1Recepção30%', 'Z3Catação74%']);
    // Sem seleção, as últimas 3 atualizações.
    expect(within(feedPanel()!).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Resumo 4'),
      expect.stringContaining('Resumo 3'),
      expect.stringContaining('Resumo 2'),
    ]);

    await userEvent.click(within(s).getByRole('button', { name: /Catação/ }));
    await waitFor(() => expect(search(router)).toBe('?zona=Z3'));
    expect(within(s).getByRole('button', { name: /Catação/ })).toHaveAttribute('aria-pressed', 'true');
    const panel = screen.getByRole('region', { name: 'Detalhe da zona' });
    expect(within(panel).getByRole('heading', { name: 'Catação' })).toBeInTheDocument();
    expect(within(panel).getByText('concluído na zona').previousElementSibling).toHaveTextContent('74%');
    const rows = within(panel).getAllByRole('button', { name: /CT-01|XX-99/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Cabine de triagem');
    expect(rows[0]).toHaveTextContent('! Atenção');
    expect(rows[1]).toHaveTextContent('sem peça no modelo 3D');
    expect(rows[1]).toHaveTextContent('▲ Atrasado');
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-selected', 'zone:Z3');
    expect(feedPanel()).not.toBeInTheDocument();

    // Clicar num item da zona seleciona o item.
    await userEvent.click(rows[0]!);
    await waitFor(() => expect(search(router)).toBe('?item=CT-01'));
    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
  });

  it('pick:CT-01 põe ?item=CT-01, abre o detalhe e esconde as atualizações', async () => {
    const { router } = setup();
    await hud();
    expect(feedPanel()).toBeInTheDocument();
    // Peça só de contexto: nada acontece.
    await userEvent.click(screen.getByRole('button', { name: 'pick:EC-01' }));
    expect(search(router)).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'pick:CT-01' }));
    await waitFor(() => expect(search(router)).toBe('?item=CT-01'));
    const panel = screen.getByRole('region', { name: 'Detalhe do item' });
    expect(await within(panel).findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(feedPanel()).not.toBeInTheDocument();
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-selected', 'item:CT-01');

    // Hover chega de volta ao canvas.
    await userEvent.click(screen.getByRole('button', { name: 'hover:CT-01' }));
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-hovered', 'CT-01');
  });

  it('Esc e pick:vazio limpam a seleção', async () => {
    const { router } = setup('/p/0427?item=CT-01');
    await hud();
    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(search(router)).toBe(''));
    expect(screen.queryByRole('region', { name: 'Detalhe do item' })).not.toBeInTheDocument();
    expect(feedPanel()).toBeInTheDocument();

    await userEvent.click(within(summary()).getByRole('button', { name: /Catação/ }));
    await waitFor(() => expect(search(router)).toBe('?zona=Z3'));
    await userEvent.click(screen.getByRole('button', { name: 'pick:vazio' }));
    await waitFor(() => expect(search(router)).toBe(''));
    expect(screen.queryByRole('region', { name: 'Detalhe da zona' })).not.toBeInTheDocument();

    // "⟲ Visão geral" também limpa.
    await userEvent.click(screen.getByRole('button', { name: 'pick:CT-01' }));
    await waitFor(() => expect(search(router)).toBe('?item=CT-01'));
    await userEvent.click(screen.getByRole('button', { name: '⟲ Visão geral' }));
    await waitFor(() => expect(search(router)).toBe(''));
  });

  it('clicar numa peça cinza (só contexto) mantém a seleção atual', async () => {
    const { router } = setup('/p/0427?item=CT-01');
    await hud();
    expect(await screen.findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'pick:EC-01' }));
    expect(search(router)).toBe('?item=CT-01');
    expect(screen.getByRole('region', { name: 'Detalhe do item' })).toBeInTheDocument();
  });

  it('detalhe de item sem peça no modelo 3D mostra "Sem peça no modelo 3D"; com peça, não', async () => {
    const { router } = setup('/p/0427?item=XX-99');
    await hud();
    const panel = screen.getByRole('region', { name: 'Detalhe do item' });
    expect(await within(panel).findByText('Sem peça no modelo 3D')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'pick:CT-01' }));
    await waitFor(() => expect(search(router)).toBe('?item=CT-01'));
    const ct = screen.getByRole('region', { name: 'Detalhe do item' });
    expect(await within(ct).findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    expect(within(ct).queryByText('Sem peça no modelo 3D')).not.toBeInTheDocument();
  });

  it('Ver nos dados → muda para ?modo=dados&item=CT-01', async () => {
    const { router } = setup('/p/0427?item=CT-01');
    await hud();
    await userEvent.click(await screen.findByRole('button', { name: 'Ver nos dados →' }));
    await waitFor(() => expect(search(router)).toBe('?item=CT-01&modo=dados'));
    expect(within(screen.getByRole('group', { name: 'Modo de visualização' })).getByRole('button', { name: 'Dados' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('"Pintar por" começa em Projeto e cada modo troca a legenda', async () => {
    const { router } = setup();
    await hud();
    const swatches = () =>
      within(legend())
        .getAllByRole('listitem')
        .map((li) => [li.textContent, (li.querySelector('[data-swatch]') as HTMLElement).style.getPropertyValue('--sc')]);
    const paint = screen.getByRole('group', { name: 'Pintar por' });
    // Padrão: cores do projeto, sem `pintar` na URL.
    expect(within(paint).getByRole('button', { name: 'Projeto' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(legend()).getByText('Cores do projeto')).toBeInTheDocument();
    expect(swatches()[0]).toEqual(['Esteiras', '#16875a']);

    await userEvent.click(within(paint).getByRole('button', { name: 'Holograma' }));
    await waitFor(() => expect(search(router)).toBe('?pintar=holo'));
    expect(within(legend()).getByText('Situação de cada peça')).toBeInTheDocument();
    expect(swatches()).toEqual([
      ['Não fabricado', '#c4ec54'],
      ['Fabricado / em transporte', '#c4ec54'],
      ['Em montagem', '#c4ec54'],
      ['Montado', '#c4ec54'],
      ['Testado e pronto', '#c4ec54'],
      ['Peça sem acompanhamento', '#68806f'],
    ]);

    await userEvent.click(within(paint).getByRole('button', { name: 'Status' }));
    await waitFor(() => expect(search(router)).toBe('?pintar=status'));
    expect(within(paint).getByRole('button', { name: 'Status' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-paint', 'status');
    expect(swatches()).toEqual([
      ['Não fabricado', '#96a89e'],
      ['Fabricado / em transporte', '#5aa8e8'],
      ['Em montagem', '#e3b33a'],
      ['Montado', '#4fb36d'],
      ['Testado e pronto', '#c8e54a'],
      ['Peça sem acompanhamento', '#68806f'],
    ]);

    await userEvent.click(within(paint).getByRole('button', { name: 'Zona' }));
    await waitFor(() => expect(search(router)).toBe('?pintar=zona'));
    expect(within(legend()).getByText('Zonas')).toBeInTheDocument();
    expect(swatches()).toEqual([
      ['Z1 · Recepção', '#b9c6be'],
      ['Z3 · Catação', '#5aa8e8'],
      ['Peça sem acompanhamento', '#68806f'],
    ]);

    await userEvent.click(within(paint).getByRole('button', { name: 'Projeto' }));
    await waitFor(() => expect(search(router)).toBe(''));
    expect(within(paint).getByRole('button', { name: 'Projeto' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('?item=XYZ desconhecido é retirado da URL', async () => {
    const { router } = setup('/p/0427?item=XYZ&pintar=status');
    await hud();
    await waitFor(() => expect(search(router)).toBe('?pintar=status'));
    expect(screen.queryByRole('region', { name: 'Detalhe do item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tempo real: overview novo com CT-01 em 80% atualiza o detalhe sem perder a seleção', async () => {
    const { router } = setup('/p/0427?item=CT-01');
    await hud();
    const panel = await screen.findByRole('region', { name: 'Detalhe do item' });
    expect(await within(panel).findByText('74%')).toBeInTheDocument();

    server.use(
      http.get('/api/projects/:id/overview', () => HttpResponse.json(withItem(80))),
      http.get('/api/items/:id', () => HttpResponse.json({ ...itemDetailFixture, item: { ...ctItem, percent: 80 } })),
    );
    act(() => FakeEventSource.last.emit('change', { type: 'item', itemId: ctItem.id }));
    expect(await within(panel).findByText('80%')).toBeInTheDocument();
    expect(search(router)).toBe('?item=CT-01');
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-selected', 'item:CT-01');
    expect(screen.getByRole('region', { name: 'Detalhe do item' })).toBe(panel);
  });

  it('item excluído enquanto selecionado fecha o painel e tira o item da URL', async () => {
    const { router } = setup('/p/0427?item=CT-01&pintar=zona');
    await hud();
    await screen.findByRole('heading', { name: 'Cabine de triagem' });

    server.use(
      http.get('/api/projects/:id/overview', () => HttpResponse.json({ ...overview, items: [orphan] })),
      http.get('/api/items/:id', () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'Item não encontrado.' } }, { status: 404 }),
      ),
    );
    act(() => FakeEventSource.last.emit('change', { type: 'item', itemId: ctItem.id }));
    await waitFor(() => expect(search(router)).toBe('?pintar=zona'));
    expect(screen.queryByRole('region', { name: 'Detalhe do item' })).not.toBeInTheDocument();
  });

  it('celular: zonas num botão e detalhe em gaveta inferior', async () => {
    mockMobile(true);
    const { router } = setup('/p/0427?modo=holo');
    await hud();
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-mobile', 'true');
    // Legenda e atualizações não aparecem; o resumo fica recolhido.
    expect(screen.queryByRole('region', { name: 'Legenda' })).not.toBeInTheDocument();
    expect(feedPanel()).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Resumo do projeto' })).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Zonas' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Linhas de zona com área de toque de 44 px: a regra `.mobile .zone` (CSS não é calculado no jsdom).
    const zoneRow = within(summary()).getByRole('button', { name: /Catação/ });
    expect(zoneRow).toHaveClass('zone');
    expect(zoneRow.closest('.mobile')).not.toBeNull();
    await userEvent.click(zoneRow);
    await waitFor(() => expect(search(router)).toBe('?modo=holo&zona=Z3'));
    // Escolher a zona recolhe o resumo e abre a gaveta.
    expect(screen.queryByRole('region', { name: 'Resumo do projeto' })).not.toBeInTheDocument();
    const sheet = screen.getByRole('dialog', { name: 'Detalhe da zona' });
    expect(within(sheet).getByRole('heading', { name: 'Catação' })).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole('button', { name: /CT-01/ }));
    await waitFor(() => expect(search(router)).toBe('?modo=holo&item=CT-01'));
    const itemSheet = screen.getByRole('dialog', { name: 'Detalhe do item' });
    expect(await within(itemSheet).findByRole('heading', { name: 'Cabine de triagem' })).toBeInTheDocument();
    await userEvent.click(within(itemSheet).getByRole('button', { name: 'Fechar gaveta' }));
    await waitFor(() => expect(search(router)).toBe('?modo=holo'));
    expect(screen.queryByRole('dialog', { name: 'Detalhe do item' })).not.toBeInTheDocument();
  });

  it('celular: a gaveta de detalhe recebe o foco ao abrir e devolve ao fechar', async () => {
    mockMobile(true);
    setup('/p/0427?modo=holo');
    await hud();
    const pick = screen.getByRole('button', { name: 'pick:CT-01' });
    await userEvent.click(pick);
    const sheet = await screen.findByRole('dialog', { name: 'Detalhe do item' });
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    await within(sheet).findByRole('heading', { name: 'Cabine de triagem' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Fechar gaveta' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Detalhe do item' })).not.toBeInTheDocument());
    expect(pick).toHaveFocus();
  });

  it('escondido no modo Dados, não mostra nem busca o detalhe do item', async () => {
    const itemRequests: string[] = [];
    const { router } = setup();
    server.use(
      http.get('/api/items/:id', ({ params }) => {
        itemRequests.push(String(params.id));
        return HttpResponse.json(itemDetailFixture);
      }),
    );
    await hud();
    await userEvent.keyboard('d');
    await waitFor(() => expect(search(router)).toBe('?modo=dados'));
    await act(() => router.navigate('/p/0427?modo=dados&item=CT-01', { replace: true }));
    expect(await screen.findByRole('heading', { name: overview.project.name })).toBeInTheDocument();
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('holo-canvas')).toHaveAttribute('data-selected', 'item:CT-01');
    expect(screen.queryByRole('region', { name: 'Detalhe do item', hidden: true })).not.toBeInTheDocument();
    expect(itemRequests).toEqual([]);
    expect(search(router)).toBe('?modo=dados&item=CT-01');
  });

  it('onContextLost muda para o modo Dados com o aviso', async () => {
    setup();
    await hud();
    await userEvent.click(screen.getByRole('button', { name: 'perder contexto' }));
    expect(await screen.findByText(NO_WEBGL)).toBeInTheDocument();
    const modes = screen.getByRole('group', { name: 'Modo de visualização' });
    expect(within(modes).getByRole('button', { name: 'Dados' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(modes).getByRole('button', { name: 'Holograma' })).toBeDisabled();
    expect(screen.queryByTestId('holo-canvas')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: overview.project.name })).toBeInTheDocument();
  });
});

describe('HUD do holograma: aviso do modelo', () => {
  beforeEach(() => vi.unstubAllGlobals());
  it('mostra sempre o aviso de modelo ilustrativo', async () => {
    setup();
    await hud();
    expect(screen.getByText('Modelo ilustrativo')).toBeInTheDocument();
  });
});
